from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    PaginationParams,
    get_client_ip,
    get_current_user,
    require_permission,
)
from app.core.database import get_db
from app.core.rbac import PermissionCode
from app.models.identity import User
from app.modules.projects.schemas import (
    ChannelCreate,
    ChannelRead,
    ChannelUpdate,
    ProjectCreate,
    ProjectMemberAssign,
    ProjectMemberRead,
    ProjectRead,
    ProjectUpdate,
)
from app.modules.projects.service import ProjectService
from app.schemas.common import PaginatedResponse

router = APIRouter(tags=["Projects & Channels"])


@router.get("/projects", response_model=PaginatedResponse[ProjectRead])
async def list_projects(
    pagination: PaginationParams = Depends(),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[ProjectRead]:
    service = ProjectService(db)
    items, total = await service.list_projects(
        actor=actor,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[ProjectRead](
        items=[ProjectRead.model_validate(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.post(
    "/projects",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_project(
    payload: ProjectCreate,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.PROJECTS_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> ProjectRead:
    service = ProjectService(db)
    project = await service.create_project(
        payload, actor=actor, ip_address=get_client_ip(request)
    )
    return ProjectRead.model_validate(project)


@router.get("/projects/{project_id}", response_model=ProjectRead)
async def get_project(
    project_id: UUID,
    _actor: User = Depends(
        require_permission(PermissionCode.PROJECTS_READ, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> ProjectRead:
    service = ProjectService(db)
    project = await service.get_project(project_id)
    return ProjectRead.model_validate(project)


@router.patch("/projects/{project_id}", response_model=ProjectRead)
async def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    request: Request,
    actor: User = Depends(
        require_permission(PermissionCode.PROJECTS_WRITE, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> ProjectRead:
    service = ProjectService(db)
    project = await service.update_project(
        project_id, payload, actor=actor, ip_address=get_client_ip(request)
    )
    return ProjectRead.model_validate(project)


@router.get("/projects/{project_id}/members", response_model=list[ProjectMemberRead])
async def list_project_members(
    project_id: UUID,
    _actor: User = Depends(
        require_permission(PermissionCode.PROJECTS_READ, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectMemberRead]:
    service = ProjectService(db)
    return await service.list_members(project_id)


@router.post(
    "/projects/{project_id}/members",
    response_model=ProjectMemberRead,
    status_code=status.HTTP_201_CREATED,
)
async def assign_project_member(
    project_id: UUID,
    payload: ProjectMemberAssign,
    request: Request,
    actor: User = Depends(
        require_permission(PermissionCode.PROJECTS_MANAGE_MEMBERS, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> ProjectMemberRead:
    service = ProjectService(db)
    return await service.assign_member(
        project_id, payload, actor=actor, ip_address=get_client_ip(request)
    )


@router.delete(
    "/projects/{project_id}/members/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_project_member(
    project_id: UUID,
    member_id: UUID,
    request: Request,
    actor: User = Depends(
        require_permission(PermissionCode.PROJECTS_MANAGE_MEMBERS, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> Response:
    service = ProjectService(db)
    await service.remove_member(
        project_id, member_id, actor=actor, ip_address=get_client_ip(request)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/projects/{project_id}/channels", response_model=list[ChannelRead])
async def list_channels(
    project_id: UUID,
    _actor: User = Depends(
        require_permission(PermissionCode.CHANNELS_READ, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[ChannelRead]:
    service = ProjectService(db)
    channels = await service.list_channels(project_id)
    return [ChannelRead.model_validate(c) for c in channels]


@router.post(
    "/projects/{project_id}/channels",
    response_model=ChannelRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_channel(
    project_id: UUID,
    payload: ChannelCreate,
    request: Request,
    actor: User = Depends(
        require_permission(PermissionCode.CHANNELS_WRITE, project_scoped=True)
    ),
    db: AsyncSession = Depends(get_db),
) -> ChannelRead:
    service = ProjectService(db)
    channel = await service.create_channel(
        project_id, payload, actor=actor, ip_address=get_client_ip(request)
    )
    return ChannelRead.model_validate(channel)


@router.patch("/channels/{channel_id}", response_model=ChannelRead)
async def update_channel(
    channel_id: UUID,
    payload: ChannelUpdate,
    request: Request,
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChannelRead:
    service = ProjectService(db)
    channel = await service.update_channel(
        channel_id, payload, actor=actor, ip_address=get_client_ip(request)
    )
    return ChannelRead.model_validate(channel)
