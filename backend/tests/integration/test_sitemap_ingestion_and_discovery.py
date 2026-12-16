from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.integrations.feeds import SourceFetchError
from app.models.intelligence import Article
from app.modules.news.service import NewsIngestionService
from tests.conftest import login_and_get_headers


def _sitemap(urls_with_age_min: list[tuple[str, int]], *, with_title_for: set[str] = frozenset()):
    now = datetime.now(UTC)
    parts = []
    for url, age in urls_with_age_min:
        ts = (now - timedelta(minutes=age)).strftime("%Y-%m-%dT%H:%M:%S+00:00")
        news = (
            f"<news:news><news:title>Sitemap title {url.rsplit("-", 1)[-1].removesuffix(".html")}</news:title>"
            f"<news:publication_date>{ts}</news:publication_date></news:news>"
            if url in with_title_for
            else ""
        )
        parts.append(f"<url><loc>{url}</loc><lastmod>{ts}</lastmod>{news}</url>")
    return (
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'
        + "".join(parts)
        + "</urlset>"
    ).encode()


def _article_page(title: str) -> bytes:
    return (
        f'<html lang="vi"><head><meta property="og:title" content="{title}">'
        '<meta property="og:description" content="Mo ta bai viet">'
        '<meta property="og:image" content="https://cdn.ex.vn/a.jpg"></head>'
        "<body>full body that must never be stored</body></html>"
    ).encode()


async def _create_sitemap_source(client: AsyncClient, headers: dict[str, str]) -> str:
    resp = await client.post(
        "/api/v1/sources",
        headers=headers,
        json={
            "name": "Ex News sitemap",
            "url": "https://ex.vn/sitemap-news.xml",
            "platform": "WEB",
            "source_type": "NEWS_WEBSITE",
            "collection_method": "SITEMAP",
            "polling_interval_sec": 600,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


async def test_sitemap_source_ingests_recent_articles_with_og_metadata(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = await login_and_get_headers(client, "test-admin@example.com", "TestPassword123!")
    source_id = await _create_sitemap_source(client, headers)

    monkeypatch.setenv("INGESTION_SITEMAP_ENRICH_PER_POLL", "2")
    get_settings.cache_clear()

    sitemap = _sitemap(
        [
            ("https://ex.vn/bai-000001.html", 5),
            ("https://ex.vn/bai-000002.html", 10),
            ("https://ex.vn/bai-000003.html", 15),
            ("https://ex.vn/bai-000004.html", 60 * 24 * 5),  # outside 48h lookback
        ],
        with_title_for={"https://ex.vn/bai-000001.html"},
    )
    pages = {
        "https://ex.vn/bai-000001.html": _article_page("OG title 1"),
        "https://ex.vn/bai-000002.html": _article_page("OG title 2"),
        "https://ex.vn/bai-000003.html": _article_page("OG title 3"),
    }
    fetched: list[str] = []

    async def fake_fetch(url: str, _headers: dict[str, str]):
        fetched.append(url)
        if url == "https://ex.vn/sitemap-news.xml":
            return url, sitemap, "application/xml"
        if url in pages:
            return url, pages[url], "text/html; charset=utf-8"
        raise SourceFetchError(code="SOURCE_HTTP_ERROR", message="404", status_code=502)

    ingestion = NewsIngestionService(db_session)
    run1 = await ingestion.poll_source(UUID(source_id), fetcher=fake_fetch)
    assert run1.status == "SUCCESS", run1.error_message
    assert run1.items_fetched == 4
    assert run1.items_created == 2  # enrichment budget = 2 per poll
    assert "https://ex.vn/bai-000004.html" not in fetched

    articles = (await db_session.execute(select(Article).order_by(Article.title))).scalars().all()
    titles = sorted(a.title for a in articles)
    # news:title from the sitemap wins over og:title
    assert titles == ["OG title 2", "Sitemap title 000001"]
    art = next(a for a in articles if a.title == "OG title 2")
    assert art.excerpt == "Mo ta bai viet"
    assert art.image_url == "https://cdn.ex.vn/a.jpg"
    assert art.language == "vi"
    assert art.raw_metadata["feed_format"] == "sitemap"
    assert all("full body" not in (a.excerpt or "") for a in articles)

    # Second poll picks up the remaining new article and dedupes the stored ones.
    run2 = await ingestion.poll_source(UUID(source_id), fetcher=fake_fetch)
    assert run2.status == "SUCCESS"
    assert run2.items_created == 1
    assert run2.items_deduplicated == 2

    get_settings.cache_clear()


async def test_sitemap_index_url_is_marked_unsupported(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await login_and_get_headers(client, "test-admin@example.com", "TestPassword123!")
    source_id = await _create_sitemap_source(client, headers)
    index = (
        b'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        b"<sitemap><loc>https://ex.vn/a.xml</loc></sitemap></sitemapindex>"
    )

    async def fake_fetch(url: str, _headers: dict[str, str]):
        return url, index, "application/xml"

    run = await NewsIngestionService(db_session).poll_source(UUID(source_id), fetcher=fake_fetch)
    assert run.status == "FAILED"
    assert "sitemap index" in (run.error_message or "")


async def test_discover_endpoint_returns_candidates_and_flags_existing_sources(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = await login_and_get_headers(client, "test-admin@example.com", "TestPassword123!")
    now = datetime.now(UTC).strftime("%a, %d %b %Y %H:%M:%S +0000")
    feed = (
        "<rss><channel><title>Ex Star</title>"
        f"<item><title>Tin sao</title><link>https://ex.vn/tin.html</link><pubDate>{now}</pubDate>"
        "</item></channel></rss>"
    ).encode()
    home = (
        b'<!DOCTYPE html><html><head><link rel="alternate" type="application/rss+xml" '
        b'href="https://ex.vn/rss/star.rss"></head><body></body></html>'
    )
    routes = {"https://ex.vn/": (home, "text/html"), "https://ex.vn/rss/star.rss": (feed, "text/xml")}

    async def fake_safe_fetch(url: str, **_kwargs):
        if url not in routes:
            raise SourceFetchError(code="SOURCE_HTTP_ERROR", message="404", status_code=502)
        body, ctype = routes[url]
        return url, body, ctype

    monkeypatch.setattr("app.modules.sources.discovery.safe_fetch_bytes", fake_safe_fetch)

    resp = await client.post("/api/v1/sources/discover", headers=headers, json={"url": "https://ex.vn/"})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert [c["url"] for c in body["candidates"]] == ["https://ex.vn/rss/star.rss"]
    cand = body["candidates"][0]
    assert cand["suggested_name"] == "Ex Star"
    assert cand["already_added"] is False

    create = await client.post(
        "/api/v1/sources",
        headers=headers,
        json={
            "name": cand["suggested_name"],
            "url": cand["url"],
            "platform": cand["platform"],
            "source_type": cand["source_type"],
            "collection_method": cand["collection_method"],
            "polling_interval_sec": cand["polling_interval_sec"],
        },
    )
    assert create.status_code == 201, create.text

    again = await client.post("/api/v1/sources/discover", headers=headers, json={"url": "https://ex.vn/"})
    assert again.json()["candidates"][0]["already_added"] is True

    social = await client.post(
        "/api/v1/sources/discover",
        headers=headers,
        json={"url": "https://www.tiktok.com/@sapbao.vn"},
    )
    assert social.status_code == 200
    assert social.json()["candidates"][0]["collection_method"] == "MANUAL_IMPORT"


async def test_legacy_rss_feed_source_type_is_mapped_to_news_website(
    client: AsyncClient,
) -> None:
    headers = await login_and_get_headers(client, "test-admin@example.com", "TestPassword123!")
    resp = await client.post(
        "/api/v1/sources",
        headers=headers,
        json={
            "name": "Legacy client source",
            "url": "https://legacy.example.vn/rss.xml",
            "platform": "RSS",
            "source_type": "RSS_FEED",
            "collection_method": "RSS",
        },
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["source_type"] == "NEWS_WEBSITE"

    patched = await client.patch(
        f"/api/v1/sources/{resp.json()['id']}",
        headers=headers,
        json={"source_type": "RSS_FEED"},
    )
    assert patched.status_code == 200
    assert patched.json()["source_type"] == "NEWS_WEBSITE"

    listed = await client.get(
        "/api/v1/sources", headers=headers, params={"source_type": "RSS_FEED"}
    )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
