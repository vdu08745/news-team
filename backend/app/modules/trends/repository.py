from datetime import datetime
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.intelligence import (
    Article,
    Event,
    EventArticle,
    EventSocialPost,
    SocialPost,
)


class TrendRepository:
    """Repository for semantic events, cluster memberships, and trend timelines."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_event_detail(self, event_id: UUID) -> Event | None:
        stmt = (
            select(Event)
            .where(Event.id == event_id)
            .options(
                selectinload(Event.article_links)
                .selectinload(EventArticle.article)
                .selectinload(Article.source),
                selectinload(Event.social_post_links)
                .selectinload(EventSocialPost.social_post)
                .selectinload(SocialPost.source),
            )
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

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
        filters = []
        if project_id is not None:
            filters.append(
                or_(Event.project_id == project_id, Event.project_id.is_(None))
            )
        if verification_status:
            filters.append(Event.verification_status == verification_status)
        if category:
            filters.append(Event.category == category)
        if search:
            like = f"%{search.strip()}%"
            filters.append(
                or_(Event.title.ilike(like), Event.summary.ilike(like))
            )

        count_stmt = select(func.count()).select_from(Event).where(*filters)
        total = int((await self.session.execute(count_stmt)).scalar_one())

        order_clause = (
            (Event.latest_updated_at.desc(), Event.trend_score.desc())
            if sort == "latest_updated_at"
            else (Event.trend_score.desc(), Event.latest_updated_at.desc())
        )
        stmt = (
            select(Event)
            .where(*filters)
            .order_by(*order_clause)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def list_candidate_events(
        self,
        *,
        since: datetime,
        project_id: UUID | None = None,
        limit: int = 200,
    ) -> list[Event]:
        filters = [
            Event.latest_updated_at >= since,
            Event.centroid_embedding.is_not(None),
        ]
        if project_id is None:
            filters.append(Event.project_id.is_(None))
        else:
            filters.append(Event.project_id == project_id)

        stmt = (
            select(Event)
            .where(*filters)
            .order_by(Event.latest_updated_at.desc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_events_for_scoring(
        self, *, since: datetime, limit: int = 200
    ) -> list[Event]:
        stmt = (
            select(Event)
            .where(Event.latest_updated_at >= since)
            .options(
                selectinload(Event.article_links)
                .selectinload(EventArticle.article)
                .selectinload(Article.source),
                selectinload(Event.social_post_links)
                .selectinload(EventSocialPost.social_post)
                .selectinload(SocialPost.source),
            )
            .order_by(Event.latest_updated_at.desc())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())
