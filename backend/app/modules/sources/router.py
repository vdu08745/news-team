from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import PaginationParams, get_client_ip, require_permission
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.rbac import PermissionCode
from app.models.identity import User
from app.modules.news.service import NewsIngestionService
from app.modules.sources.discovery import SourceDiscoveryService
from app.modules.sources.repository import SourceRepository
from app.modules.sources.schemas import (
    CollectionRunRead,
    NewsSourceCreate,
    NewsSourceRead,
    NewsSourceUpdate,
    SourceDiscoverRequest,
    SourceDiscoverResponse,
    SourcePollResponse,
)
from app.modules.sources.service import SourceService
from app.schemas.common import PaginatedResponse
from app.workers.tasks.phase2 import poll_single_source_task

router = APIRouter(prefix="/sources", tags=["Sources"])


@router.get("", response_model=PaginatedResponse[NewsSourceRead])
async def list_sources(
    project_id: UUID | None = Query(default=None),
    include_global: bool = Query(default=True),
    source_type: str | None = Query(default=None),
    platform: str | None = Query(default=None),
    enabled: bool | None = Query(default=None),
    access_status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.SOURCES_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[NewsSourceRead]:
    service = SourceService(db)
    items, total = await service.list_sources(
        project_id=project_id,
        include_global=include_global,
        source_type=source_type,
        platform=platform,
        enabled=enabled,
        access_status=access_status,
        search=search,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[NewsSourceRead](
        items=[NewsSourceRead.from_orm_model(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.post(
    "",
    response_model=NewsSourceRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_source(
    payload: NewsSourceCreate,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.SOURCES_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> NewsSourceRead:
    service = SourceService(db)
    source = await service.create_source(
        payload, actor=actor, ip_address=get_client_ip(request)
    )
    return NewsSourceRead.from_orm_model(source)


@router.post(
    "/discover",
    response_model=SourceDiscoverResponse,
    dependencies=[Depends(rate_limit("sources:discover", limit=20))],
)
async def discover_source(
    payload: SourceDiscoverRequest,
    _actor: User = Depends(require_permission(PermissionCode.SOURCES_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> SourceDiscoverResponse:
    """Detect feeds/sitemaps/social profiles behind a pasted URL and preview them."""
    result = await SourceDiscoveryService().discover(str(payload.url))
    existing = await SourceRepository(db).existing_urls([c.url for c in result.candidates])
    for candidate in result.candidates:
        candidate.already_added = candidate.url in existing
    return result


@router.get("/{source_id}", response_model=NewsSourceRead)
async def get_source(
    source_id: UUID,
    _actor: User = Depends(require_permission(PermissionCode.SOURCES_READ)),
    db: AsyncSession = Depends(get_db),
) -> NewsSourceRead:
    service = SourceService(db)
    source = await service.get_source(source_id)
    return NewsSourceRead.from_orm_model(source)


@router.patch("/{source_id}", response_model=NewsSourceRead)
async def update_source(
    source_id: UUID,
    payload: NewsSourceUpdate,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.SOURCES_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> NewsSourceRead:
    service = SourceService(db)
    source = await service.update_source(
        source_id, payload, actor=actor, ip_address=get_client_ip(request)
    )
    return NewsSourceRead.from_orm_model(source)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(
    source_id: UUID,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.SOURCES_WRITE)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    service = SourceService(db)
    await service.delete_source(
        source_id, actor=actor, ip_address=get_client_ip(request)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{source_id}/poll", response_model=SourcePollResponse)
async def trigger_source_poll(
    source_id: UUID,
    mode: Literal["async", "sync"] = Query(default="async"),
    _actor: User = Depends(require_permission(PermissionCode.SOURCES_POLL)),
    db: AsyncSession = Depends(get_db),
) -> SourcePollResponse:
    source_service = SourceService(db)
    await source_service.get_source(source_id)

    if mode == "sync":
        ingestion = NewsIngestionService(db)
        run = await ingestion.poll_source(source_id)
        return SourcePollResponse(
            source_id=source_id,
            mode="sync",
            queued=False,
            run=CollectionRunRead.model_validate(run),
        )

    async_result = poll_single_source_task.delay(str(source_id))
    return SourcePollResponse(
        source_id=source_id,
        mode="async",
        queued=True,
        task_id=str(async_result.id),
        run=None,
    )


@router.get("/{source_id}/runs", response_model=PaginatedResponse[CollectionRunRead])
async def list_source_runs(
    source_id: UUID,
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.SOURCES_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[CollectionRunRead]:
    service = SourceService(db)
    items, total = await service.list_runs(
        source_id, page=pagination.page, page_size=pagination.page_size
    )
    return PaginatedResponse[CollectionRunRead](
        items=[CollectionRunRead.model_validate(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )
