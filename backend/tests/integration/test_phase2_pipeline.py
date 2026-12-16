from uuid import UUID

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.embeddings.provider import EmbeddingProvider
from app.modules.news.service import NewsIngestionService
from app.modules.trends.service import TrendService
from tests.conftest import login_and_get_headers


class DeterministicTopicEmbeddingProvider(EmbeddingProvider):
    """Test embedding provider mapping related topics into tight cosine clusters."""

    dimensions = 1536
    model_name = "test-topic-1536"

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            lower = text.lower()
            vec = [0.0] * self.dimensions
            if "semiconductor" in lower or "chip" in lower:
                vec[0] = 0.99
                vec[1] = 0.14 if "export" in lower else 0.05
            elif "central bank" in lower or "interest rate" in lower:
                vec[10] = 1.0
            else:
                vec[20] = 1.0
            vectors.append(vec)
        return vectors


async def _create_user_and_assign_role(
    client: AsyncClient,
    admin_headers: dict[str, str],
    *,
    email: str,
    password: str,
    role_name: str,
    project_id: str,
) -> dict[str, str]:
    u_resp = await client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={"email": email, "full_name": role_name, "password": password},
    )
    assert u_resp.status_code == 201, u_resp.text
    user_id = u_resp.json()["id"]

    m_resp = await client.post(
        f"/api/v1/projects/{project_id}/members",
        headers=admin_headers,
        json={"user_id": user_id, "role_name": role_name},
    )
    assert m_resp.status_code == 201, m_resp.text
    return await login_and_get_headers(client, email, password)


async def test_phase2_end_to_end_ingestion_clustering_and_rbac(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    admin_headers = await login_and_get_headers(
        client, "test-admin@example.com", "TestPassword123!"
    )

    proj_resp = await client.post(
        "/api/v1/projects",
        headers=admin_headers,
        json={"name": "Tech Newsroom", "slug": "tech-newsroom"},
    )
    assert proj_resp.status_code == 201, proj_resp.text
    project_id = proj_resp.json()["id"]

    writer_headers = await _create_user_and_assign_role(
        client,
        admin_headers,
        email="writer-p2@newsroom.dev",
        password="WriterPass123!",
        role_name="WRITER",
        project_id=project_id,
    )
    researcher_headers = await _create_user_and_assign_role(
        client,
        admin_headers,
        email="researcher-p2@newsroom.dev",
        password="ResearchPass123!",
        role_name="RESEARCHER",
        project_id=project_id,
    )

    # SSRF check on source creation
    ssrf_resp = await client.post(
        "/api/v1/sources",
        headers=admin_headers,
        json={
            "name": "Metadata Exploit",
            "url": "http://169.254.169.254/latest/meta-data/",
            "platform": "RSS",
            "source_type": "NEWS_WEBSITE",
            "collection_method": "RSS",
        },
    )
    assert ssrf_resp.status_code == 422
    assert ssrf_resp.json()["error"]["code"] == "SSRF_BLOCKED"

    # RBAC check: WRITER cannot create sources
    forbidden_resp = await client.post(
        "/api/v1/sources",
        headers=writer_headers,
        json={
            "name": "Writer Attempt",
            "url": "https://feeds.example.com/tech.xml",
            "platform": "RSS",
            "source_type": "NEWS_WEBSITE",
            "collection_method": "RSS",
        },
    )
    assert forbidden_resp.status_code == 403

    # Create two independent high-reliability RSS sources + one manual social source
    src1_resp = await client.post(
        "/api/v1/sources",
        headers=admin_headers,
        json={
            "name": "Global Tech Wire",
            "url": "https://wire.example.com/rss.xml",
            "platform": "RSS",
            "source_type": "NEWS_WEBSITE",
            "collection_method": "RSS",
            "reliability_score": 0.90,
        },
    )
    assert src1_resp.status_code == 201
    src1_id = src1_resp.json()["id"]

    src2_resp = await client.post(
        "/api/v1/sources",
        headers=admin_headers,
        json={
            "name": "Policy Monitor Daily",
            "url": "https://policy.example.com/feed.xml",
            "platform": "RSS",
            "source_type": "NEWS_WEBSITE",
            "collection_method": "RSS",
            "reliability_score": 0.85,
        },
    )
    assert src2_resp.status_code == 201
    src2_id = src2_resp.json()["id"]

    social_src_resp = await client.post(
        "/api/v1/sources",
        headers=admin_headers,
        json={
            "name": "Competitor TikTok Watch",
            "url": "https://www.tiktok.com/@competitor",
            "platform": "TIKTOK",
            "source_type": "KOL_KOC_ACCOUNT",
            "collection_method": "MANUAL_IMPORT",
            "reliability_score": 0.40,
        },
    )
    assert social_src_resp.status_code == 201
    social_src_id = social_src_resp.json()["id"]

    # Poll fixtures via NewsIngestionService with DeterministicTopicEmbeddingProvider
    rss_1 = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Wire</title>
      <item>
        <guid>w-1</guid>
        <title>New Semiconductor Export Rules Announced</title>
        <link>https://wire.example.com/articles/chip-rules?utm_source=feed</link>
        <description>Regulators unveiled updated chip export restrictions for advanced AI accelerators.</description>
        <pubDate>Wed, 16 Dec 2026 08:00:00 GMT</pubDate>
      </item>
      <item>
        <guid>w-2</guid>
        <title>Central Bank Holds Interest Rate Steady</title>
        <link>https://wire.example.com/articles/rates</link>
        <description>Monetary policy committee voted to keep the benchmark interest rate unchanged.</description>
        <pubDate>Wed, 16 Dec 2026 07:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""

    rss_2 = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Policy</title>
      <item>
        <guid>p-1</guid>
        <title>Chip Export Controls Expanded by Trade Ministry</title>
        <link>https://policy.example.com/chip-export-controls</link>
        <description>Trade officials confirmed new semiconductor licensing thresholds taking effect next month.</description>
        <pubDate>Wed, 16 Dec 2026 09:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""

    embedder = DeterministicTopicEmbeddingProvider()
    ingestion = NewsIngestionService(db_session, embedding_provider=embedder)

    async def fake_fetch_1(url: str, _headers: dict[str, str]):
        return url, rss_1, "application/rss+xml"

    async def fake_fetch_2(url: str, _headers: dict[str, str]):
        return url, rss_2, "application/rss+xml"

    run1 = await ingestion.poll_source(UUID(src1_id), fetcher=fake_fetch_1)
    assert run1.status == "SUCCESS"
    assert run1.items_created == 2
    assert run1.items_deduplicated == 0

    # Re-polling identical feed deduplicates everything
    run1_repeat = await ingestion.poll_source(UUID(src1_id), fetcher=fake_fetch_1)
    assert run1_repeat.status == "SUCCESS"
    assert run1_repeat.items_created == 0
    assert run1_repeat.items_deduplicated == 2

    run2 = await ingestion.poll_source(UUID(src2_id), fetcher=fake_fetch_2)
    assert run2.status == "SUCCESS"
    assert run2.items_created == 1

    # Verify runs endpoint & articles feed endpoint
    runs_resp = await client.get(
        f"/api/v1/sources/{src1_id}/runs", headers=researcher_headers
    )
    assert runs_resp.status_code == 200
    assert runs_resp.json()["total"] == 2

    articles_resp = await client.get(
        "/api/v1/articles",
        headers=researcher_headers,
        params={"search": "semiconductor"},
    )
    assert articles_resp.status_code == 200
    assert articles_resp.json()["total"] == 2

    # Import a social post on the same topic
    import_resp = await client.post(
        "/api/v1/social-posts/import",
        headers=admin_headers,
        json={
            "source_id": social_src_id,
            "posts": [
                {
                    "platform": "TIKTOK",
                    "external_post_id": "tt-9001",
                    "post_url": "https://www.tiktok.com/@competitor/video/9001?utm_medium=share",
                    "author_handle": "@competitor",
                    "text_excerpt": "Breaking down the new semiconductor chip export rules!",
                    "engagement_metrics": {
                        "views": 25000,
                        "likes": 1800,
                        "comments": 95,
                        "shares": 210,
                    },
                }
            ],
        },
    )
    assert import_resp.status_code == 201
    assert import_resp.json()["created"] == 1

    # Re-embed social post with deterministic provider and cluster via TrendService
    social_posts = await ingestion.repo.list_unembedded_social_posts()
    assert len(social_posts) == 0  # already embedded during import, override to match cluster
    posts_all, _ = await ingestion.repo.list_social_posts()
    for p in posts_all:
        p.embedding = (await embedder.embed_texts([p.text_excerpt or ""]))[0]
    await db_session.commit()

    trend_service = TrendService(db_session, embedding_provider=embedder)
    recluster = await trend_service.cluster_unassigned_items()
    assert recluster.clustered_articles == 3
    assert recluster.clustered_social_posts == 1
    assert recluster.events_created == 2  # chip cluster + central bank cluster
    assert recluster.events_updated == 0

    # Import a second social post on the same topic and verify incremental update
    import_resp_2 = await client.post(
        "/api/v1/social-posts/import",
        headers=admin_headers,
        json={
            "source_id": social_src_id,
            "posts": [
                {
                    "platform": "TIKTOK",
                    "external_post_id": "tt-9002",
                    "post_url": "https://www.tiktok.com/@competitor/video/9002",
                    "author_handle": "@competitor",
                    "text_excerpt": "Follow-up on semiconductor export licensing",
                    "engagement_metrics": {"views": 5000, "likes": 300, "comments": 10, "shares": 20},
                }
            ],
        },
    )
    assert import_resp_2.status_code == 201
    new_post_id = UUID(import_resp_2.json()["items"][0]["id"])
    posts_all_2, _ = await ingestion.repo.list_social_posts()
    for p in posts_all_2:
        if p.id == new_post_id:
            p.embedding = (await embedder.embed_texts([p.text_excerpt or ""]))[0]
    await db_session.commit()

    recluster_2 = await trend_service.cluster_unassigned_items()
    assert recluster_2.clustered_social_posts == 1
    assert recluster_2.events_created == 0
    assert recluster_2.events_updated == 1

    # Verify HTTP /events/recluster endpoint RBAC & response
    recluster_forbidden = await client.post(
        "/api/v1/events/recluster", headers=writer_headers
    )
    assert recluster_forbidden.status_code == 403
    recluster_http = await client.post(
        "/api/v1/events/recluster", headers=researcher_headers
    )
    assert recluster_http.status_code == 200

    # Query Trending API as researcher
    events_resp = await client.get("/api/v1/events", headers=researcher_headers)
    assert events_resp.status_code == 200
    events_data = events_resp.json()["items"]
    assert len(events_data) == 2

    top_event = events_data[0]
    assert top_event["article_count"] == 2
    assert top_event["social_post_count"] == 2
    # Multi-source high reliability may suggest CORROBORATED, NEVER CONFIRMED
    assert top_event["verification_status"] == "CORROBORATED"
    assert float(top_event["trend_score"]) > 0

    detail_resp = await client.get(
        f"/api/v1/events/{top_event['id']}", headers=researcher_headers
    )
    assert detail_resp.status_code == 200
    assert len(detail_resp.json()["articles"]) == 2
    assert len(detail_resp.json()["social_posts"]) == 2

    timeline_resp = await client.get(
        f"/api/v1/events/{top_event['id']}/timeline", headers=researcher_headers
    )
    assert timeline_resp.status_code == 200
    assert len(timeline_resp.json()["trend_history"]) >= 1
    assert len(timeline_resp.json()["timeline_items"]) == 4
