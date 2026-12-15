from collections.abc import Callable
from uuid import UUID

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.exceptions import (
    AuthenticationError,
    PermissionDeniedError,
    ValidationAppError,
)
from app.core.logging import user_id_ctx
from app.core.rbac import PermissionCode
from app.core.rbac_check import user_has_permission
from app.core.security import decode_access_token
from app.models.identity import User
from app.modules.users.repository import UserRepository

bearer_scheme = HTTPBearer(auto_error=False)


class PaginationParams:
    def __init__(
        self,
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=25, ge=1, le=100),
    ) -> None:
        self.page = page
        self.page_size = page_size


def get_client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AuthenticationError(
            message="Missing or invalid Authorization header",
            code="AUTHENTICATION_REQUIRED",
        )

    payload = decode_access_token(credentials.credentials)
    try:
        user_id = UUID(str(payload["sub"]))
    except ValueError as exc:
        raise AuthenticationError(
            message="Invalid token subject",
            code="INVALID_TOKEN",
        ) from exc

    repo = UserRepository(db)
    user = await repo.get_user_by_id(user_id)
    if user is None or not user.is_active:
        raise AuthenticationError(
            message="User account not found or inactive",
            code="USER_UNAVAILABLE",
        )

    user_id_ctx.set(str(user.id))
    return user


def _resolve_project_id(request: Request, project_id_param: str) -> UUID | None:
    raw = request.path_params.get(project_id_param) or request.headers.get(
        "X-Project-Id"
    )
    if not raw:
        return None
    try:
        return UUID(str(raw))
    except ValueError as exc:
        raise ValidationAppError(
            message="Invalid project_id UUID",
            code="INVALID_PROJECT_ID",
        ) from exc


def require_permission(
    permission: PermissionCode,
    *,
    project_scoped: bool = False,
    project_id_param: str = "project_id",
) -> Callable:
    """FastAPI dependency enforcing backend RBAC permissions."""

    async def dependency(
        request: Request,
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        if current_user.is_superuser:
            return current_user

        project_id: UUID | None = None
        if project_scoped:
            project_id = _resolve_project_id(request, project_id_param)
            if project_id is None:
                raise PermissionDeniedError(
                    message="Project context is required for this operation",
                    code="PROJECT_CONTEXT_REQUIRED",
                )
        else:
            project_id = _resolve_project_id(request, project_id_param)

        allowed = await user_has_permission(
            db,
            user=current_user,
            permission=permission,
            project_id=project_id,
        )
        if not allowed:
            raise PermissionDeniedError(
                message=f"Permission '{permission.value}' is required",
                details={
                    "permission": permission.value,
                    "project_id": str(project_id) if project_id else None,
                },
            )
        return current_user

    return dependency
