from datetime import datetime
from uuid import UUID

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.identity import (
    AuditLog,
    Permission,
    RefreshToken,
    Role,
    User,
)
from app.models.projects import ProjectMember


class UserRepository:
    """Persistence helpers for users, roles, refresh tokens, and audit logs."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_user_by_id(self, user_id: UUID) -> User | None:
        stmt = select(User).where(User.id == user_id, User.deleted_at.is_(None))
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_user_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        stmt = select(User).where(User.email == normalized, User.deleted_at.is_(None))
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_users(
        self,
        *,
        search: str | None = None,
        is_active: bool | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[User], int]:
        stmt: Select[tuple[User]] = select(User).where(User.deleted_at.is_(None))
        count_stmt = select(func.count(User.id)).where(User.deleted_at.is_(None))

        if search:
            term = f"%{search.strip().lower()}%"
            cond = or_(
                func.lower(User.email).like(term),
                func.lower(User.full_name).like(term),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if is_active is not None:
            stmt = stmt.where(User.is_active == is_active)
            count_stmt = count_stmt.where(User.is_active == is_active)

        stmt = (
            stmt.order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total

    async def get_user_memberships_with_roles(
        self, user_id: UUID
    ) -> list[ProjectMember]:
        stmt = (
            select(ProjectMember)
            .where(ProjectMember.user_id == user_id)
            .options(
                selectinload(ProjectMember.project),
                selectinload(ProjectMember.role).selectinload(Role.permissions),
            )
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_role_by_id(self, role_id: UUID) -> Role | None:
        stmt = (
            select(Role)
            .where(Role.id == role_id)
            .options(selectinload(Role.permissions))
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def get_role_by_name(self, name: str) -> Role | None:
        stmt = (
            select(Role)
            .where(Role.name == name)
            .options(selectinload(Role.permissions))
        )
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def list_roles(self) -> list[Role]:
        stmt = (
            select(Role)
            .options(selectinload(Role.permissions))
            .order_by(Role.name.asc())
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def list_permissions(self) -> list[Permission]:
        stmt = select(Permission).order_by(Permission.code.asc())
        return list((await self.session.execute(stmt)).scalars().all())

    async def get_refresh_token_by_hash(self, token_hash: str) -> RefreshToken | None:
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def revoke_all_user_refresh_tokens(
        self, user_id: UUID, revoked_at: datetime
    ) -> None:
        stmt = select(RefreshToken).where(
            RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)
        )
        tokens = (await self.session.execute(stmt)).scalars().all()
        for token in tokens:
            token.revoked_at = revoked_at

    async def list_audit_logs(
        self,
        *,
        project_id: UUID | None = None,
        actor_id: UUID | None = None,
        action: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[AuditLog], int]:
        stmt = select(AuditLog)
        count_stmt = select(func.count(AuditLog.id))

        if project_id is not None:
            stmt = stmt.where(AuditLog.project_id == project_id)
            count_stmt = count_stmt.where(AuditLog.project_id == project_id)
        if actor_id is not None:
            stmt = stmt.where(AuditLog.actor_id == actor_id)
            count_stmt = count_stmt.where(AuditLog.actor_id == actor_id)
        if action:
            stmt = stmt.where(AuditLog.action == action)
            count_stmt = count_stmt.where(AuditLog.action == action)

        stmt = (
            stmt.order_by(AuditLog.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())
        items = list((await self.session.execute(stmt)).scalars().all())
        return items, total
