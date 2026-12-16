from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.intelligence import CollectionRun, NewsSource
from app.models.mixins import utcnow


class SourceRepository:
    """SQLAlchemy repository for news_sources and collection_runs."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_id(self, source_id: UUID) -> NewsSource | None:
        stmt = select(NewsSource).where(
            NewsSource.id == source_id,
            NewsSource.deleted_at.is_(None),
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_sources(
        self,
        *,
        project_id: UUID | None = None,
        include_global: bool = True,
        source_type: str | None = None,
        platform: str | None = None,
        enabled: bool | None = None,
        access_status: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[NewsSource], int]:
        filters = [NewsSource.deleted_at.is_(None)]
        if project_id is not None:
            if include_global:
                filters.append(
                    or_(
                        NewsSource.project_id == project_id,
                        NewsSource.project_id.is_(None),
                    )
                )
            else:
                filters.append(NewsSource.project_id == project_id)
        if source_type:
            filters.append(NewsSource.source_type == source_type)
        if platform:
            filters.append(NewsSource.platform == platform)
        if enabled is not None:
            filters.append(NewsSource.enabled == enabled)
        if access_status:
            filters.append(NewsSource.access_status == access_status)
        if search:
            like = f"%{search.strip()}%"
            filters.append(
                or_(
                    NewsSource.name.ilike(like),
                    NewsSource.url.ilike(like),
                )
            )

        count_stmt = select(func.count()).select_from(NewsSource).where(*filters)
        total = int((await self.session.execute(count_stmt)).scalar_one())

        stmt = (
            select(NewsSource)
            .where(*filters)
            .order_by(NewsSource.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def existing_urls(self, urls: list[str]) -> set[str]:
        if not urls:
            return set()
        stmt = select(NewsSource.url).where(
            NewsSource.deleted_at.is_(None),
            NewsSource.url.in_(urls),
        )
        return set((await self.session.execute(stmt)).scalars().all())

    async def list_due_source_ids(self, *, limit: int = 50) -> list[UUID]:
        now = utcnow()
        stmt = (
            select(NewsSource.id)
            .where(
                NewsSource.deleted_at.is_(None),
                NewsSource.enabled.is_(True),
                NewsSource.access_status.in_(["ACTIVE", "RATE_LIMITED"]),
                NewsSource.collection_method != "MANUAL_IMPORT",
                or_(
                    NewsSource.next_poll_at.is_(None),
                    NewsSource.next_poll_at <= now,
                ),
            )
            .order_by(NewsSource.next_poll_at.asc().nullsfirst())
            .limit(limit)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_runs(
        self,
        source_id: UUID,
        *,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[CollectionRun], int]:
        count_stmt = (
            select(func.count())
            .select_from(CollectionRun)
            .where(CollectionRun.source_id == source_id)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())

        stmt = (
            select(CollectionRun)
            .where(CollectionRun.source_id == source_id)
            .order_by(CollectionRun.started_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total
