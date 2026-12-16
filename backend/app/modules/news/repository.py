from datetime import datetime
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.intelligence import (
    Article,
    EventArticle,
    EventSocialPost,
    NewsSource,
    SocialPost,
)


class NewsRepository:
    """Repository for normalized articles and social posts."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_article_by_id(self, article_id: UUID) -> Article | None:
        stmt = (
            select(Article)
            .options(selectinload(Article.source))
            .where(Article.id == article_id)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def existing_url_hashes(self, url_hashes: list[str]) -> set[str]:
        if not url_hashes:
            return set()
        stmt = select(Article.url_hash).where(Article.url_hash.in_(url_hashes))
        return set((await self.session.execute(stmt)).scalars().all())

    async def find_existing_article(
        self, *, url_hash: str, content_hash: str
    ) -> Article | None:
        stmt = (
            select(Article)
            .where(
                or_(
                    Article.url_hash == url_hash,
                    Article.content_hash == content_hash,
                )
            )
            .limit(1)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_articles(
        self,
        *,
        source_id: UUID | None = None,
        project_id: UUID | None = None,
        search: str | None = None,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Article], int]:
        filters = []
        if source_id is not None:
            filters.append(Article.source_id == source_id)
        if project_id is not None:
            filters.append(
                or_(
                    NewsSource.project_id == project_id,
                    NewsSource.project_id.is_(None),
                )
            )
        if search:
            like = f"%{search.strip()}%"
            filters.append(
                or_(
                    Article.title.ilike(like),
                    Article.excerpt.ilike(like),
                    Article.author.ilike(like),
                )
            )
        if from_date is not None:
            filters.append(Article.published_at >= from_date)
        if to_date is not None:
            filters.append(Article.published_at <= to_date)

        count_stmt = (
            select(func.count())
            .select_from(Article)
            .join(NewsSource, Article.source_id == NewsSource.id)
            .where(*filters)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())

        stmt = (
            select(Article)
            .join(NewsSource, Article.source_id == NewsSource.id)
            .options(selectinload(Article.source))
            .where(*filters)
            .order_by(Article.published_at.desc().nullslast(), Article.fetched_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def find_existing_social_post(
        self, *, platform: str, external_post_id: str
    ) -> SocialPost | None:
        stmt = select(SocialPost).where(
            SocialPost.platform == platform,
            SocialPost.external_post_id == external_post_id,
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_social_posts(
        self,
        *,
        source_id: UUID | None = None,
        platform: str | None = None,
        project_id: UUID | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[SocialPost], int]:
        filters = []
        if source_id is not None:
            filters.append(SocialPost.source_id == source_id)
        if platform:
            filters.append(SocialPost.platform == platform)
        if project_id is not None:
            filters.append(
                or_(
                    NewsSource.project_id == project_id,
                    NewsSource.project_id.is_(None),
                )
            )
        if search:
            like = f"%{search.strip()}%"
            filters.append(
                or_(
                    SocialPost.author_handle.ilike(like),
                    SocialPost.text_excerpt.ilike(like),
                )
            )

        count_stmt = (
            select(func.count())
            .select_from(SocialPost)
            .join(NewsSource, SocialPost.source_id == NewsSource.id)
            .where(*filters)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())

        stmt = (
            select(SocialPost)
            .join(NewsSource, SocialPost.source_id == NewsSource.id)
            .options(selectinload(SocialPost.source))
            .where(*filters)
            .order_by(
                SocialPost.published_at.desc().nullslast(),
                SocialPost.fetched_at.desc(),
            )
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def list_unembedded_articles(self, *, limit: int = 100) -> list[Article]:
        stmt = (
            select(Article)
            .where(Article.embedding.is_(None))
            .order_by(Article.fetched_at.asc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_unembedded_social_posts(self, *, limit: int = 100) -> list[SocialPost]:
        stmt = (
            select(SocialPost)
            .where(SocialPost.embedding.is_(None))
            .order_by(SocialPost.fetched_at.asc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_unclustered_articles(self, *, limit: int = 100) -> list[Article]:
        linked_subq = select(EventArticle.article_id)
        stmt = (
            select(Article)
            .options(selectinload(Article.source))
            .where(
                Article.embedding.is_not(None),
                ~Article.id.in_(linked_subq),
            )
            .order_by(Article.fetched_at.asc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_unclustered_social_posts(self, *, limit: int = 100) -> list[SocialPost]:
        linked_subq = select(EventSocialPost.social_post_id)
        stmt = (
            select(SocialPost)
            .options(selectinload(SocialPost.source))
            .where(
                SocialPost.embedding.is_not(None),
                ~SocialPost.id.in_(linked_subq),
            )
            .order_by(SocialPost.fetched_at.asc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())
