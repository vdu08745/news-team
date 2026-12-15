from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import PermissionDeniedError
from app.core.rbac import PermissionCode
from app.models.identity import Role, User
from app.models.projects import ProjectMember


async def user_has_permission(
    session: AsyncSession,
    *,
    user: User,
    permission: PermissionCode,
    project_id: UUID | None = None,
) -> bool:
    """Check whether a user holds `permission` globally or within `project_id`."""
    if user.is_superuser:
        return True

    stmt = (
        select(ProjectMember)
        .where(ProjectMember.user_id == user.id)
        .options(selectinload(ProjectMember.role).selectinload(Role.permissions))
    )
    if project_id is not None:
        stmt = stmt.where(ProjectMember.project_id == project_id)

    memberships = (await session.execute(stmt)).scalars().all()
    for membership in memberships:
        if membership.role is None:
            continue
        for perm in membership.role.permissions:
            if perm.code == permission.value:
                return True
    return False


async def assert_project_permission(
    session: AsyncSession,
    *,
    user: User,
    project_id: UUID,
    permission: PermissionCode,
) -> None:
    """Raise PermissionDeniedError if `user` lacks `permission` on `project_id`."""
    allowed = await user_has_permission(
        session,
        user=user,
        permission=permission,
        project_id=project_id,
    )
    if not allowed:
        raise PermissionDeniedError(
            message=f"Missing permission '{permission.value}' for project {project_id}",
            details={"permission": permission.value, "project_id": str(project_id)},
        )
