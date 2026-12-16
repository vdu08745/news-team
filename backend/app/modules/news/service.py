import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError, NotFoundError
from app.core.logging import get_logger
from app.core.rbac import PermissionCode
from app.core.rbac_check import assert_project_permission
from app.integrations.embeddings import EmbeddingProvider, get_embedding_provider
from app.integrations.feeds import (
    FetchedArticleItem,
    RSSFeedAdapter,
    SitemapEntry,
    SourceAuthError,
    SourceFetchError,
    SourceRateLimitError,
    SourceUnsupportedError,
    WebsiteAPIFeedAdapter,
    canonicalize_url,
    compute_content_hash,
    parse_datetime_flexible,
    parse_page_metadata,
    parse_sitemap,
    safe_fetch_bytes,
    sha256_hex,
    truncate_excerpt,
)
from app.integrations.llm import LLMProvider, get_llm_provider
from app.integrations.social import AuthorizedSocialFeedAdapter, normalize_social_entry
from app.models.identity import User
from app.models.intelligence import (
    AccessStatus,
    Article,
    CollectionMethod,
    CollectionRun,
    CollectionRunStatus,
    NewsSource,
    SocialPost,
    SourceType,
)
from app.models.mixins import utcnow
from app.modules.news.repository import NewsRepository
from app.modules.news.schemas import SocialPostImportRequest
from app.modules.sources.service import SourceService
from app.modules.users.service import record_audit_log

logger = get_logger(__name__)

FetcherFn = Callable[[str, dict[str, str]], Awaitable[tuple[str, bytes, str | None]]]

_SOCIAL_SOURCE_TYPES = frozenset(
    {
        SourceType.TIKTOK_ACCOUNT.value,
        SourceType.FACEBOOK_PAGE.value,
        SourceType.PUBLIC_FIGURE.value,
        SourceType.KOL_KOC_ACCOUNT.value,
    }
)


class NewsIngestionService:
    """Ingests, normalizes, deduplicates, and embeds articles and social posts."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        embedding_provider: EmbeddingProvider | None = None,
        llm_provider: LLMProvider | None = None,
    ) -> None:
        self.session = session
        self.repo = NewsRepository(session)
        self.source_service = SourceService(session)
        self.embedding_provider = embedding_provider or get_embedding_provider()
        self.llm_provider = llm_provider or get_llm_provider()

    async def poll_source(
        self,
        source_id: UUID,
        *,
        fetcher: FetcherFn | None = None,
        celery_task_id: str | None = None,
    ) -> CollectionRun:
        source = await self.source_service.get_source(source_id)
        settings = get_settings()
        started_at = utcnow()
        run = CollectionRun(
            source_id=source.id,
            status=CollectionRunStatus.RUNNING.value,
            started_at=started_at,
            celery_task_id=celery_task_id,
        )
        self.session.add(run)
        await self.session.flush()

        try:
            headers = {"User-Agent": settings.ingestion_user_agent}
            auth_config = self.source_service.decrypt_auth_config(source)

            if source.collection_method == CollectionMethod.MANUAL_IMPORT.value:
                raise SourceUnsupportedError(
                    "MANUAL_IMPORT sources cannot be polled automatically"
                )

            is_social = (
                source.source_type in _SOCIAL_SOURCE_TYPES
                and source.collection_method != CollectionMethod.RSS.value
            )
            if is_social:
                social_adapter = AuthorizedSocialFeedAdapter()
                headers.update(
                    social_adapter.ensure_authorized(
                        collection_method=source.collection_method,
                        auth_config=auth_config,
                    )
                )
            elif auth_config and auth_config.get("bearer_token"):
                headers["Authorization"] = f"Bearer {auth_config['bearer_token']}"

            fetch = fetcher or self._default_fetcher
            final_url, body, content_type = await fetch(source.url, headers)

            if source.collection_method == CollectionMethod.SITEMAP.value:
                created, deduped, fetched = await self._ingest_sitemap_payload(
                    source, body=body, fetcher=fetch, headers=headers
                )
            elif is_social:
                created, deduped, fetched = await self._ingest_social_payload(
                    source, body=body
                )
            else:
                created, deduped, fetched = await self._ingest_article_payload(
                    source,
                    final_url=final_url,
                    body=body,
                    content_type=content_type,
                )

            finished_at = utcnow()
            run.status = CollectionRunStatus.SUCCESS.value
            run.finished_at = finished_at
            run.items_fetched = fetched
            run.items_created = created
            run.items_deduplicated = deduped

            source.access_status = AccessStatus.ACTIVE.value
            source.consecutive_failures = 0
            source.last_error = None
            source.last_polled_at = finished_at
            source.next_poll_at = finished_at + timedelta(
                seconds=source.polling_interval_sec
            )
            await self.session.commit()
            await self.session.refresh(run)
            return run

        except Exception as exc:
            finished_at = utcnow()
            run.status = CollectionRunStatus.FAILED.value
            run.finished_at = finished_at
            run.error_message = str(exc)[:1000]

            source.last_polled_at = finished_at
            source.last_error = str(exc)[:1000]
            source.consecutive_failures += 1

            if isinstance(exc, SourceAuthError):
                source.access_status = AccessStatus.AUTH_REQUIRED.value
                source.next_poll_at = None
            elif isinstance(exc, SourceUnsupportedError):
                source.access_status = AccessStatus.UNSUPPORTED.value
                source.next_poll_at = None
            elif isinstance(exc, SourceRateLimitError):
                source.access_status = AccessStatus.RATE_LIMITED.value
                source.next_poll_at = finished_at + timedelta(
                    seconds=max(source.polling_interval_sec, 900)
                )
            else:
                backoff_sec = min(3600, 60 * (2 ** min(source.consecutive_failures, 6)))
                if source.consecutive_failures >= 5:
                    source.access_status = AccessStatus.ERROR.value
                source.next_poll_at = finished_at + timedelta(seconds=backoff_sec)

            await self.session.commit()
            await self.session.refresh(run)
            logger.warning(
                "source_poll_failed",
                source_id=str(source.id),
                error=str(exc),
                access_status=source.access_status,
            )
            if isinstance(exc, SourceFetchError):
                return run
            return run

    @staticmethod
    async def _default_fetcher(
        url: str, headers: dict[str, str]
    ) -> tuple[str, bytes, str | None]:
        settings = get_settings()
        return await safe_fetch_bytes(
            url,
            headers=headers,
            timeout=settings.ingestion_http_timeout_sec,
            max_bytes=settings.ingestion_max_response_bytes,
        )

    @staticmethod
    def _newest_first[ItemT](
        items: list[ItemT], key: Callable[[ItemT], datetime | None], limit: int
    ) -> list[ItemT]:
        epoch = datetime.min.replace(tzinfo=UTC)
        ordered = sorted(items, key=lambda it: key(it) or epoch, reverse=True)
        return ordered[: max(1, limit)]

    async def _ingest_article_payload(
        self,
        source: NewsSource,
        *,
        final_url: str,
        body: bytes,
        content_type: str | None,
    ) -> tuple[int, int, int]:
        use_json = (
            source.collection_method == CollectionMethod.OFFICIAL_API.value
            or (content_type and "json" in content_type.lower())
            or body.lstrip().startswith((b"{", b"["))
        )
        adapter = WebsiteAPIFeedAdapter() if use_json else RSSFeedAdapter()
        parsed_items = adapter.parse(body, source_url=final_url)
        limited = self._newest_first(
            parsed_items,
            key=lambda it: it.published_at,
            limit=get_settings().ingestion_max_items_per_poll,
        )
        created, deduped = await self._persist_article_items(source, limited)
        return created, deduped, len(parsed_items)

    async def _ingest_sitemap_payload(
        self,
        source: NewsSource,
        *,
        body: bytes,
        fetcher: FetcherFn,
        headers: dict[str, str],
    ) -> tuple[int, int, int]:
        """Ingest a sitemap: keep recent URLs, read titles from og: metadata for new ones."""
        settings = get_settings()
        parsed = parse_sitemap(body)
        if parsed.kind == "index":
            raise SourceUnsupportedError(
                "URL is a sitemap index; add one of its child sitemaps instead "
                "(use source discovery to pick a news/category sitemap)"
            )

        cutoff = utcnow() - timedelta(hours=settings.ingestion_sitemap_lookback_hours)
        recent = [
            e for e in parsed.entries if e.best_timestamp is None or e.best_timestamp >= cutoff
        ]
        recent = self._newest_first(
            recent,
            key=lambda e: e.best_timestamp,
            limit=settings.ingestion_max_items_per_poll,
        )

        by_hash: dict[str, SitemapEntry] = {}
        for entry in recent:
            canonical = canonicalize_url(entry.url)
            by_hash.setdefault(sha256_hex(canonical), entry)
        existing = await self.repo.existing_url_hashes(list(by_hash))
        deduped = len(recent) - len(by_hash) + len(existing)
        new_entries = [e for h, e in by_hash.items() if h not in existing]

        # Entries beyond the per-poll enrichment budget are simply left for the
        # next poll (they are not stored yet, so they will still be "new").
        budget = settings.ingestion_sitemap_enrich_per_poll
        to_build = new_entries[: max(budget, 0)] if budget >= 0 else new_entries
        semaphore = asyncio.Semaphore(max(1, settings.ingestion_sitemap_enrich_concurrency))

        async def build(entry: SitemapEntry) -> FetchedArticleItem | None:
            async with semaphore:
                return await self._sitemap_entry_to_item(entry, fetcher=fetcher, headers=headers)

        built = await asyncio.gather(*(build(e) for e in to_build))
        items = [item for item in built if item is not None]
        created, more_deduped = await self._persist_article_items(source, items)
        return created, deduped + more_deduped, len(parsed.entries)

    async def _sitemap_entry_to_item(
        self,
        entry: SitemapEntry,
        *,
        fetcher: FetcherFn,
        headers: dict[str, str],
    ) -> FetchedArticleItem | None:
        title = entry.news_title
        excerpt: str | None = None
        image_url = entry.image_url
        language = entry.news_language
        published_at = entry.best_timestamp
        canonical = canonicalize_url(entry.url)
        try:
            final_url, page, content_type = await fetcher(entry.url, headers)
            meta = parse_page_metadata(page, base_url=final_url, content_type=content_type)
            title = title or meta.title
            excerpt = meta.description
            image_url = image_url or meta.image_url
            language = language or meta.language
            published_at = entry.news_published_at or parse_datetime_flexible(
                meta.published_time
            ) or published_at
        except (AppError, ValueError) as exc:
            logger.info("sitemap_article_meta_failed", url=entry.url, error=str(exc))
            if not title:
                return None  # retry on next poll
        if not title:
            return None
        excerpt = truncate_excerpt(excerpt, max_chars=500)
        return FetchedArticleItem(
            external_id=None,
            canonical_url=canonical,
            url_hash=sha256_hex(canonical),
            content_hash=compute_content_hash(title, excerpt),
            title=title,
            excerpt=excerpt,
            author=None,
            language=language[:16] if language else None,
            image_url=image_url,
            published_at=published_at,
            raw_metadata={"feed_format": "sitemap"},
        )

    async def _persist_article_items(
        self, source: NewsSource, parsed_items: list[FetchedArticleItem]
    ) -> tuple[int, int]:
        created_articles: list[Article] = []
        deduped = 0
        seen_url_hashes: set[str] = set()
        seen_content_hashes: set[str] = set()

        for item in parsed_items:
            if (
                item.url_hash in seen_url_hashes
                or item.content_hash in seen_content_hashes
            ):
                deduped += 1
                continue
            existing = await self.repo.find_existing_article(
                url_hash=item.url_hash,
                content_hash=item.content_hash,
            )
            if existing is not None:
                deduped += 1
                seen_url_hashes.add(item.url_hash)
                seen_content_hashes.add(item.content_hash)
                continue

            seen_url_hashes.add(item.url_hash)
            seen_content_hashes.add(item.content_hash)
            excerpt = truncate_excerpt(item.excerpt, max_chars=500)
            article = Article(
                source_id=source.id,
                external_id=item.external_id,
                canonical_url=item.canonical_url,
                url_hash=item.url_hash,
                content_hash=item.content_hash,
                title=item.title,
                excerpt=excerpt,
                author=item.author,
                language=item.language,
                image_url=item.image_url,
                published_at=item.published_at,
                fetched_at=utcnow(),
                raw_metadata=item.raw_metadata,
            )
            created_articles.append(article)

        if created_articles:
            texts = [
                f"{art.title}\n{art.excerpt or ''}".strip()
                for art in created_articles
            ]
            vectors = await self.embedding_provider.embed_texts(texts)
            for art, vec in zip(created_articles, vectors, strict=False):
                art.embedding = vec
                art.embedding_model = self.embedding_provider.model_name
                try:
                    llm_res = await self.llm_provider.generate_text(
                        f"Summarize briefly in neutral newsroom style:\n{art.title}\n{art.excerpt or ''}",
                        max_tokens=160,
                    )
                    art.ai_summary = llm_res.text
                except Exception as exc:
                    logger.warning("article_ai_summary_skipped", error=str(exc))
                self.session.add(art)

        await self.session.flush()
        return len(created_articles), deduped

    async def _ingest_social_payload(
        self,
        source: NewsSource,
        *,
        body: bytes,
    ) -> tuple[int, int, int]:
        adapter = AuthorizedSocialFeedAdapter()
        parsed_items = adapter.parse_payload(body, default_platform=source.platform)
        created_posts: list[SocialPost] = []
        deduped = 0
        seen_keys: set[tuple[str, str]] = set()

        for item in parsed_items:
            key = (item.platform, item.external_post_id)
            if key in seen_keys:
                deduped += 1
                continue
            existing = await self.repo.find_existing_social_post(
                platform=item.platform,
                external_post_id=item.external_post_id,
            )
            if existing is not None:
                deduped += 1
                seen_keys.add(key)
                continue

            seen_keys.add(key)
            post = SocialPost(
                source_id=source.id,
                platform=item.platform,
                external_post_id=item.external_post_id,
                post_url=item.post_url,
                author_handle=item.author_handle,
                text_excerpt=item.text_excerpt,
                media_thumbnail_url=item.media_thumbnail_url,
                engagement_metrics=item.engagement_metrics,
                published_at=item.published_at,
                fetched_at=utcnow(),
            )
            created_posts.append(post)

        if created_posts:
            texts = [
                f"{p.author_handle}: {p.text_excerpt or ''}".strip()
                for p in created_posts
            ]
            vectors = await self.embedding_provider.embed_texts(texts)
            for post, vec in zip(created_posts, vectors, strict=False):
                post.embedding = vec
                self.session.add(post)

        await self.session.flush()
        return len(created_posts), deduped, len(parsed_items)

    async def import_social_posts(
        self,
        payload: SocialPostImportRequest,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> tuple[int, int, list[SocialPost]]:
        source = await self.source_service.get_source(payload.source_id)
        if source.project_id is not None:
            await assert_project_permission(
                self.session,
                user=actor,
                project_id=source.project_id,
                permission=PermissionCode.SOCIAL_POSTS_IMPORT,
            )

        created_posts: list[SocialPost] = []
        deduped = 0
        seen_keys: set[tuple[str, str]] = set()

        for raw in payload.posts:
            normalized = normalize_social_entry(
                {
                    "platform": raw.platform.value if raw.platform else source.platform,
                    "external_post_id": raw.external_post_id,
                    "post_url": str(raw.post_url),
                    "author_handle": raw.author_handle,
                    "text_excerpt": raw.text_excerpt,
                    "media_thumbnail_url": (
                        str(raw.media_thumbnail_url) if raw.media_thumbnail_url else None
                    ),
                    "engagement_metrics": raw.engagement_metrics.model_dump(),
                    "published_at": (
                        raw.published_at.isoformat() if raw.published_at else None
                    ),
                },
                default_platform=source.platform,
            )
            key = (normalized.platform, normalized.external_post_id)
            if key in seen_keys:
                deduped += 1
                continue
            existing = await self.repo.find_existing_social_post(
                platform=normalized.platform,
                external_post_id=normalized.external_post_id,
            )
            if existing is not None:
                deduped += 1
                seen_keys.add(key)
                continue

            seen_keys.add(key)
            post = SocialPost(
                source_id=source.id,
                platform=normalized.platform,
                external_post_id=normalized.external_post_id,
                post_url=normalized.post_url,
                author_handle=normalized.author_handle,
                text_excerpt=normalized.text_excerpt,
                media_thumbnail_url=normalized.media_thumbnail_url,
                engagement_metrics=normalized.engagement_metrics,
                published_at=normalized.published_at,
                fetched_at=utcnow(),
            )
            created_posts.append(post)

        if created_posts:
            texts = [
                f"{p.author_handle}: {p.text_excerpt or ''}".strip()
                for p in created_posts
            ]
            vectors = await self.embedding_provider.embed_texts(texts)
            for post, vec in zip(created_posts, vectors, strict=False):
                post.embedding = vec
                self.session.add(post)

        await record_audit_log(
            self.session,
            action="social_posts.import",
            resource_type="news_source",
            actor_id=actor.id,
            project_id=source.project_id,
            resource_id=source.id,
            ip_address=ip_address,
            details={
                "source_id": str(source.id),
                "created": len(created_posts),
                "deduplicated": deduped,
            },
        )
        await self.session.commit()
        for post in created_posts:
            await self.session.refresh(post)
            post.source = source
        return len(created_posts), deduped, created_posts

    async def get_article(self, article_id: UUID) -> Article:
        article = await self.repo.get_article_by_id(article_id)
        if article is None:
            raise NotFoundError(message="Article not found", code="ARTICLE_NOT_FOUND")
        return article
