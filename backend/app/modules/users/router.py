from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    PaginationParams,
    get_client_ip,
    get_current_user,
    require_permission,
)
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.rbac import PermissionCode
from app.models.identity import User
from app.modules.users.schemas import (
    AuditLogRead,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RoleRead,
    TokenResponse,
    UserCreate,
    UserMeResponse,
    UserRead,
    UserUpdate,
)
from app.modules.users.service import AuthService, UserService
from app.schemas.common import PaginatedResponse

router = APIRouter(tags=["Auth & Users"])


@router.post(
    "/auth/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:login"))],
)
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    service = AuthService(db)
    return await service.login(
        email=payload.email,
        password=payload.password,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/auth/refresh",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("auth:refresh"))],
)
async def refresh_tokens(
    payload: RefreshRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    service = AuthService(db)
    return await service.refresh(
        raw_refresh_token=payload.refresh_token,
        ip_address=get_client_ip(request),
    )


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    payload: LogoutRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    service = AuthService(db)
    await service.logout(
        raw_refresh_token=payload.refresh_token,
        actor_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/auth/me", response_model=UserMeResponse)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    service = UserService(db)
    return await service.get_me(current_user)


@router.get("/users", response_model=PaginatedResponse[UserRead])
async def list_users(
    search: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.USERS_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[UserRead]:
    service = UserService(db)
    items, total = await service.list_users(
        search=search,
        is_active=is_active,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[UserRead](
        items=[UserRead.model_validate(u) for u in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.post(
    "/users",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_user(
    payload: UserCreate,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.USERS_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> UserRead:
    service = UserService(db)
    user = await service.create_user(
        payload, actor=actor, ip_address=get_client_ip(request)
    )
    return UserRead.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserRead)
async def update_user(
    user_id: UUID,
    payload: UserUpdate,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.USERS_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> UserRead:
    service = UserService(db)
    user = await service.update_user(
        user_id, payload, actor=actor, ip_address=get_client_ip(request)
    )
    return UserRead.model_validate(user)


@router.get("/roles", response_model=list[RoleRead])
async def list_roles(
    _actor: User = Depends(require_permission(PermissionCode.ROLES_READ)),
    db: AsyncSession = Depends(get_db),
) -> list[RoleRead]:
    service = UserService(db)
    roles = await service.list_roles()
    return [RoleRead.model_validate(role) for role in roles]


@router.get("/audit-logs", response_model=PaginatedResponse[AuditLogRead])
async def list_audit_logs(
    project_id: UUID | None = Query(default=None),
    actor_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.AUDIT_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[AuditLogRead]:
    service = UserService(db)
    items, total = await service.list_audit_logs(
        project_id=project_id,
        actor_id=actor_id,
        action=action,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[AuditLogRead](
        items=[AuditLogRead.model_validate(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )
