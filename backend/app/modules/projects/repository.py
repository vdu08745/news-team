from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.projects import Channel, Project, ProjectMember


class ProjectRepository:
    """Persistence helpers for projects, members, and channels."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_project_by_id(self, project_id: UUID) -> Project | None:
        stmt = select(Project).where(
            Project.id == project_id, Project.deleted_at.is_(None)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_project_by_slug(self, slug: str) -> Project | None:
        stmt = select(Project).where(
            Project.slug == slug, Project.deleted_at.is_(None)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_projects(
        self,
        *,
        user_id: UUID | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Project], int]:
        stmt = select(Project).where(Project.deleted_at.is_(None))
        count_stmt = select(func.count(Project.id)).where(Project.deleted_at.is_(None))

        if user_id is not None:
            member_project_ids = select(ProjectMember.project_id).where(
                ProjectMember.user_id == user_id
            )
            stmt = stmt.where(Project.id.in_(member_project_ids))
            count_stmt = count_stmt.where(Project.id.in_(member_project_ids))

        stmt = (
            stmt.order_by(Project.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def list_project_members(self, project_id: UUID) -> list[ProjectMember]:
        stmt = (
            select(ProjectMember)
            .where(ProjectMember.project_id == project_id)
            .options(
                selectinload(ProjectMember.user),
                selectinload(ProjectMember.role),
            )
            .order_by(ProjectMember.created_at.asc())
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_membership(
        self, project_id: UUID, user_id: UUID, role_id: UUID
    ) -> ProjectMember | None:
        stmt = select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
            ProjectMember.role_id == role_id,
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_membership_by_id(
        self, project_id: UUID, member_id: UUID
    ) -> ProjectMember | None:
        stmt = (
            select(ProjectMember)
            .where(
                ProjectMember.id == member_id,
                ProjectMember.project_id == project_id,
            )
            .options(
                selectinload(ProjectMember.user),
                selectinload(ProjectMember.role),
            )
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_channels(self, project_id: UUID) -> list[Channel]:
        stmt = (
            select(Channel)
            .where(Channel.project_id == project_id, Channel.deleted_at.is_(None))
            .order_by(Channel.created_at.asc())
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_channel_by_id(self, channel_id: UUID) -> Channel | None:
        stmt = select(Channel).where(
            Channel.id == channel_id, Channel.deleted_at.is_(None)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_channel_by_name(
        self, project_id: UUID, name: str
    ) -> Channel | None:
        stmt = select(Channel).where(
            Channel.project_id == project_id,
            Channel.name == name,
            Channel.deleted_at.is_(None),
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()
