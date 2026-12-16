from datetime import timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.integrations.embeddings import (
    EmbeddingProvider,
    cosine_similarity,
    get_embedding_provider,
)
from app.integrations.llm import LLMProvider, get_llm_provider
from app.models.intelligence import (
    Event,
    EventArticle,
    EventSocialPost,
    VerificationStatus,
)
from app.models.mixins import utcnow
from app.modules.news.repository import NewsRepository
from app.modules.trends.repository import TrendRepository
from app.modules.trends.schemas import (
    EventArticleItemRead,
    EventDetailRead,
    EventEntity,
    EventSocialPostItemRead,
    EventTimelineRead,
    ReclusterResponse,
    TrendSnapshot,
)
from app.modules.trends.scoring import (
    compute_trend_score,
    ensure_utc,
    update_running_centroid,
)


def _as_float_list(raw_vec: Any) -> list[float] | None:
    if raw_vec is None:
        return None
    if isinstance(raw_vec, list):
        return [float(x) for x in raw_vec]
    return [float(x) for x in list(raw_vec)]


class TrendService:
    """Semantic clustering, trend scoring, and event retrieval service."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        embedding_provider: EmbeddingProvider | None = None,
        llm_provider: LLMProvider | None = None,
    ) -> None:
        self.session = session
        self.repo = TrendRepository(session)
        self.news_repo = NewsRepository(session)
        self.embedding_provider = embedding_provider or get_embedding_provider()
        self.llm_provider = llm_provider or get_llm_provider()

    async def list_events(
        self,
        *,
        project_id: UUID | None = None,
        verification_status: str | None = None,
        category: str | None = None,
        search: str | None = None,
        sort: str = "trend_score",
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Event], int]:
        return await self.repo.list_events(
            project_id=project_id,
            verification_status=verification_status,
            category=category,
            search=search,
            sort=sort,
            page=page,
            page_size=page_size,
        )

    async def get_event_detail(self, event_id: UUID) -> EventDetailRead:
        event = await self.repo.get_event_detail(event_id)
        if event is None:
            raise NotFoundError(message="Event not found", code="EVENT_NOT_FOUND")

        articles = [
            EventArticleItemRead(
                article_id=link.article.id,
                source_id=link.article.source_id,
                source_name=(
                    link.article.source.name if link.article.source else None
                ),
                title=link.article.title,
                canonical_url=link.article.canonical_url,
                excerpt=link.article.excerpt,
                published_at=link.article.published_at,
                similarity_score=link.similarity_score,
                added_at=link.added_at,
            )
            for link in sorted(
                event.article_links, key=lambda ln: ln.added_at, reverse=True
            )
            if link.article is not None
        ]
        social_posts = [
            EventSocialPostItemRead(
                social_post_id=link.social_post.id,
                source_id=link.social_post.source_id,
                source_name=(
                    link.social_post.source.name if link.social_post.source else None
                ),
                platform=link.social_post.platform,
                author_handle=link.social_post.author_handle,
                post_url=link.social_post.post_url,
                text_excerpt=link.social_post.text_excerpt,
                engagement_metrics=link.social_post.engagement_metrics or {},
                published_at=link.social_post.published_at,
                similarity_score=link.similarity_score,
                added_at=link.added_at,
            )
            for link in sorted(
                event.social_post_links, key=lambda ln: ln.added_at, reverse=True
            )
            if link.social_post is not None
        ]

        return EventDetailRead(
            id=event.id,
            project_id=event.project_id,
            title=event.title,
            summary=event.summary,
            category=event.category,
            entities=[EventEntity(**e) for e in (event.entities or [])],
            first_detected_at=event.first_detected_at,
            latest_updated_at=event.latest_updated_at,
            trend_score=event.trend_score,
            verification_status=event.verification_status,
            article_count=event.article_count,
            social_post_count=event.social_post_count,
            created_at=event.created_at,
            updated_at=event.updated_at,
            trend_history=[TrendSnapshot(**s) for s in (event.trend_history or [])],
            articles=articles,
            social_posts=social_posts,
        )

    async def get_event_timeline(self, event_id: UUID) -> EventTimelineRead:
        detail = await self.get_event_detail(event_id)
        timeline_items: list[dict[str, Any]] = []
        for art in detail.articles:
            timeline_items.append(
                {
                    "type": "article",
                    "id": str(art.article_id),
                    "title": art.title,
                    "source_name": art.source_name,
                    "timestamp": (art.published_at or art.added_at).isoformat(),
                    "similarity_score": float(art.similarity_score),
                }
            )
        for post in detail.social_posts:
            timeline_items.append(
                {
                    "type": "social_post",
                    "id": str(post.social_post_id),
                    "title": f"{post.author_handle} ({post.platform})",
                    "source_name": post.source_name,
                    "timestamp": (post.published_at or post.added_at).isoformat(),
                    "similarity_score": float(post.similarity_score),
                }
            )
        timeline_items.sort(key=lambda item: item["timestamp"], reverse=True)
        return EventTimelineRead(
            event_id=detail.id,
            title=detail.title,
            verification_status=detail.verification_status,
            trend_score=detail.trend_score,
            trend_history=detail.trend_history,
            timeline_items=timeline_items,
        )

    async def embed_missing_items(self) -> tuple[int, int]:
        articles = await self.news_repo.list_unembedded_articles(limit=100)
        if articles:
            vectors = await self.embedding_provider.embed_texts(
                [f"{a.title}\n{a.excerpt or ''}".strip() for a in articles]
            )
            for article, vec in zip(articles, vectors, strict=False):
                article.embedding = vec
                article.embedding_model = self.embedding_provider.model_name

        posts = await self.news_repo.list_unembedded_social_posts(limit=100)
        if posts:
            post_vectors = await self.embedding_provider.embed_texts(
                [f"{p.author_handle}: {p.text_excerpt or ''}".strip() for p in posts]
            )
            for post, vec in zip(posts, post_vectors, strict=False):
                post.embedding = vec

        await self.session.flush()
        return len(articles), len(posts)

    async def cluster_unassigned_items(self) -> ReclusterResponse:
        embedded_articles, embedded_posts = await self.embed_missing_items()
        settings = get_settings()
        threshold = settings.clustering_similarity_threshold
        lookback_since = utcnow() - timedelta(hours=settings.clustering_lookback_hours)

        unclustered_articles = await self.news_repo.list_unclustered_articles(limit=100)
        unclustered_posts = await self.news_repo.list_unclustered_social_posts(limit=100)

        candidate_cache: dict[UUID | None, list[Event]] = {}
        created_event_ids: set[UUID] = set()
        updated_event_ids: set[UUID] = set()

        async def _get_candidates(project_id: UUID | None) -> list[Event]:
            if project_id not in candidate_cache:
                candidate_cache[project_id] = await self.repo.list_candidate_events(
                    since=lookback_since,
                    project_id=project_id,
                )
            return candidate_cache[project_id]

        for article in unclustered_articles:
            vec = _as_float_list(article.embedding)
            if not vec:
                continue
            project_id = article.source.project_id if article.source else None
            candidates = await _get_candidates(project_id)

            best_event: Event | None = None
            best_sim = -1.0
            for evt in candidates:
                centroid = _as_float_list(evt.centroid_embedding)
                if not centroid:
                    continue
                sim = cosine_similarity(vec, centroid)
                if sim > best_sim:
                    best_sim = sim
                    best_event = evt

            now = utcnow()
            if best_event is not None and best_sim >= threshold:
                total_existing = best_event.article_count + best_event.social_post_count
                best_event.centroid_embedding = update_running_centroid(
                    _as_float_list(best_event.centroid_embedding),
                    vec,
                    total_existing,
                )
                best_event.article_count += 1
                best_event.latest_updated_at = max(
                    ensure_utc(best_event.latest_updated_at),
                    ensure_utc(article.published_at or article.fetched_at),
                )
                self.session.add(
                    EventArticle(
                        event_id=best_event.id,
                        article_id=article.id,
                        similarity_score=Decimal(f"{best_sim:.4f}"),
                        added_at=now,
                    )
                )
                updated_event_ids.add(best_event.id)
            else:
                structured, _ = await self.llm_provider.generate_structured(
                    f"{article.title}\n{article.excerpt or ''}".strip()
                )
                detected_at = ensure_utc(article.published_at or article.fetched_at)
                new_event = Event(
                    project_id=project_id,
                    title=str(structured.get("title") or article.title)[:300],
                    summary=str(
                        structured.get("summary")
                        or article.ai_summary
                        or article.excerpt
                        or article.title
                    ),
                    category=str(structured.get("category") or "GENERAL")[:80],
                    entities=list(structured.get("entities") or []),
                    first_detected_at=detected_at,
                    latest_updated_at=detected_at,
                    trend_score=Decimal("0.0000"),
                    trend_history=[],
                    # Workers never auto-set CONFIRMED
                    verification_status=VerificationStatus.UNVERIFIED.value,
                    centroid_embedding=vec,
                    article_count=1,
                    social_post_count=0,
                )
                self.session.add(new_event)
                await self.session.flush()
                self.session.add(
                    EventArticle(
                        event_id=new_event.id,
                        article_id=article.id,
                        similarity_score=Decimal("1.0000"),
                        added_at=now,
                    )
                )
                candidates.insert(0, new_event)
                created_event_ids.add(new_event.id)

        for post in unclustered_posts:
            vec = _as_float_list(post.embedding)
            if not vec:
                continue
            project_id = post.source.project_id if post.source else None
            candidates = await _get_candidates(project_id)

            best_event = None
            best_sim = -1.0
            for evt in candidates:
                centroid = _as_float_list(evt.centroid_embedding)
                if not centroid:
                    continue
                sim = cosine_similarity(vec, centroid)
                if sim > best_sim:
                    best_sim = sim
                    best_event = evt

            now = utcnow()
            if best_event is not None and best_sim >= threshold:
                total_existing = best_event.article_count + best_event.social_post_count
                best_event.centroid_embedding = update_running_centroid(
                    _as_float_list(best_event.centroid_embedding),
                    vec,
                    total_existing,
                )
                best_event.social_post_count += 1
                best_event.latest_updated_at = max(
                    ensure_utc(best_event.latest_updated_at),
                    ensure_utc(post.published_at or post.fetched_at),
                )
                self.session.add(
                    EventSocialPost(
                        event_id=best_event.id,
                        social_post_id=post.id,
                        similarity_score=Decimal(f"{best_sim:.4f}"),
                        added_at=now,
                    )
                )
                updated_event_ids.add(best_event.id)
            else:
                structured, _ = await self.llm_provider.generate_structured(
                    f"{post.author_handle}: {post.text_excerpt or ''}".strip()
                )
                detected_at = ensure_utc(post.published_at or post.fetched_at)
                new_event = Event(
                    project_id=project_id,
                    title=str(
                        structured.get("title")
                        or f"{post.author_handle} on {post.platform}"
                    )[:300],
                    summary=str(
                        structured.get("summary") or post.text_excerpt or post.post_url
                    ),
                    category=str(structured.get("category") or "GENERAL")[:80],
                    entities=list(structured.get("entities") or []),
                    first_detected_at=detected_at,
                    latest_updated_at=detected_at,
                    trend_score=Decimal("0.0000"),
                    trend_history=[],
                    # Social posts must never promote verification status
                    verification_status=VerificationStatus.UNVERIFIED.value,
                    centroid_embedding=vec,
                    article_count=0,
                    social_post_count=1,
                )
                self.session.add(new_event)
                await self.session.flush()
                self.session.add(
                    EventSocialPost(
                        event_id=new_event.id,
                        social_post_id=post.id,
                        similarity_score=Decimal("1.0000"),
                        added_at=now,
                    )
                )
                candidates.insert(0, new_event)
                created_event_ids.add(new_event.id)

        await self.session.flush()
        await self.recompute_trend_scores(commit=False)
        await self.session.commit()

        return ReclusterResponse(
            embedded_articles=embedded_articles,
            embedded_social_posts=embedded_posts,
            clustered_articles=len(unclustered_articles),
            clustered_social_posts=len(unclustered_posts),
            events_created=len(created_event_ids),
            events_updated=len(updated_event_ids - created_event_ids),
        )

    async def recompute_trend_scores(self, *, commit: bool = True) -> int:
        now = utcnow()
        since = now - timedelta(days=7)
        events = await self.repo.list_events_for_scoring(since=since)

        for event in events:
            source_ids: set[UUID] = set()
            reliabilities: list[float] = []
            high_reliability_news_sources: set[UUID] = set()
            recent_6h = 0
            recent_24h = 0
            social_engagement = 0

            cutoff_6h = now - timedelta(hours=6)
            cutoff_24h = now - timedelta(hours=24)

            for link in event.article_links:
                art = link.article
                if art is None:
                    continue
                source_ids.add(art.source_id)
                if art.source is not None:
                    rel = float(art.source.reliability_score)
                    reliabilities.append(rel)
                    if rel >= 0.7:
                        high_reliability_news_sources.add(art.source_id)
                ts = ensure_utc(art.published_at or art.fetched_at)
                if ts >= cutoff_6h:
                    recent_6h += 1
                if ts >= cutoff_24h:
                    recent_24h += 1

            for link in event.social_post_links:
                post = link.social_post
                if post is None:
                    continue
                source_ids.add(post.source_id)
                if post.source is not None:
                    reliabilities.append(float(post.source.reliability_score))
                ts = ensure_utc(post.published_at or post.fetched_at)
                if ts >= cutoff_6h:
                    recent_6h += 1
                if ts >= cutoff_24h:
                    recent_24h += 1
                metrics = post.engagement_metrics or {}
                social_engagement += (
                    int(metrics.get("views", 0) or 0)
                    + 3 * int(metrics.get("likes", 0) or 0)
                    + 5 * int(metrics.get("comments", 0) or 0)
                    + 8 * int(metrics.get("shares", 0) or 0)
                )

            avg_reliability = (
                sum(reliabilities) / len(reliabilities) if reliabilities else 0.5
            )
            total_items = len(event.article_links) + len(event.social_post_links)
            score = compute_trend_score(
                now=now,
                latest_updated_at=event.latest_updated_at,
                recent_6h_count=recent_6h,
                recent_24h_count=recent_24h,
                total_items=total_items,
                unique_source_count=len(source_ids),
                avg_reliability=avg_reliability,
                total_social_engagement=social_engagement,
            )
            event.trend_score = score

            # Suggest CORROBORATED only from >=2 high-reliability news sources; NEVER CONFIRMED.
            if (
                event.verification_status == VerificationStatus.UNVERIFIED.value
                and len(high_reliability_news_sources) >= 2
            ):
                event.verification_status = VerificationStatus.CORROBORATED.value

            history = list(event.trend_history or [])
            history.append(
                {
                    "ts": now.isoformat(),
                    "score": float(score),
                    "count": total_items,
                }
            )
            event.trend_history = history[-48:]

        if commit:
            await self.session.commit()
        else:
            await self.session.flush()
        return len(events)
