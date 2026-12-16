from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import PaginationParams, require_permission
from app.core.database import get_db
from app.core.rbac import PermissionCode
from app.models.identity import User
from app.modules.trends.schemas import (
    EventDetailRead,
    EventRead,
    EventTimelineRead,
    ReclusterResponse,
)
from app.modules.trends.service import TrendService
from app.schemas.common import PaginatedResponse

router = APIRouter(prefix="/events", tags=["Trends & Events"])


@router.get("", response_model=PaginatedResponse[EventRead])
async def list_events(
    project_id: UUID | None = Query(default=None),
    verification_status: str | None = Query(default=None),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    sort: str = Query(default="trend_score", pattern="^(trend_score|latest_updated_at)$"),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.EVENTS_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[EventRead]:
    service = TrendService(db)
    items, total = await service.list_events(
        project_id=project_id,
        verification_status=verification_status,
        category=category,
        search=search,
        sort=sort,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[EventRead](
        items=[EventRead.model_validate(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.post("/recluster", response_model=ReclusterResponse)
async def recluster_events(
    _actor: User = Depends(require_permission(PermissionCode.EVENTS_VERIFY)),
    db: AsyncSession = Depends(get_db),
) -> ReclusterResponse:
    service = TrendService(db)
    return await service.cluster_unassigned_items()


@router.get("/{event_id}", response_model=EventDetailRead)
async def get_event(
    event_id: UUID,
    _actor: User = Depends(require_permission(PermissionCode.EVENTS_READ)),
    db: AsyncSession = Depends(get_db),
) -> EventDetailRead:
    service = TrendService(db)
    return await service.get_event_detail(event_id)


@router.get("/{event_id}/timeline", response_model=EventTimelineRead)
async def get_event_timeline(
    event_id: UUID,
    _actor: User = Depends(require_permission(PermissionCode.EVENTS_READ)),
    db: AsyncSession = Depends(get_db),
) -> EventTimelineRead:
    service = TrendService(db)
    return await service.get_event_timeline(event_id)
