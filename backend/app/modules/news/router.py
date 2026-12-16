from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import PaginationParams, get_client_ip, require_permission
from app.core.database import get_db
from app.core.rbac import PermissionCode
from app.models.identity import User
from app.modules.news.repository import NewsRepository
from app.modules.news.schemas import (
    ArticleRead,
    SocialPostImportRequest,
    SocialPostImportResponse,
    SocialPostRead,
)
from app.modules.news.service import NewsIngestionService
from app.schemas.common import PaginatedResponse

router = APIRouter(tags=["News & Competitors"])


@router.get("/articles", response_model=PaginatedResponse[ArticleRead])
async def list_articles(
    source_id: UUID | None = Query(default=None),
    project_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    from_date: datetime | None = Query(default=None),
    to_date: datetime | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.ARTICLES_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[ArticleRead]:
    repo = NewsRepository(db)
    items, total = await repo.list_articles(
        source_id=source_id,
        project_id=project_id,
        search=search,
        from_date=from_date,
        to_date=to_date,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[ArticleRead](
        items=[ArticleRead.from_orm_model(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.get("/articles/{article_id}", response_model=ArticleRead)
async def get_article(
    article_id: UUID,
    _actor: User = Depends(require_permission(PermissionCode.ARTICLES_READ)),
    db: AsyncSession = Depends(get_db),
) -> ArticleRead:
    service = NewsIngestionService(db)
    article = await service.get_article(article_id)
    return ArticleRead.from_orm_model(article)


@router.get("/social-posts", response_model=PaginatedResponse[SocialPostRead])
async def list_social_posts(
    source_id: UUID | None = Query(default=None),
    platform: str | None = Query(default=None),
    project_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    _actor: User = Depends(require_permission(PermissionCode.SOCIAL_POSTS_READ)),
    db: AsyncSession = Depends(get_db),
) -> PaginatedResponse[SocialPostRead]:
    repo = NewsRepository(db)
    items, total = await repo.list_social_posts(
        source_id=source_id,
        platform=platform,
        project_id=project_id,
        search=search,
        page=pagination.page,
        page_size=pagination.page_size,
    )
    return PaginatedResponse[SocialPostRead](
        items=[SocialPostRead.from_orm_model(item) for item in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
        has_next=(pagination.page * pagination.page_size) < total,
    )


@router.post(
    "/social-posts/import",
    response_model=SocialPostImportResponse,
    status_code=status.HTTP_201_CREATED,
)
async def import_social_posts(
    payload: SocialPostImportRequest,
    request: Request,
    actor: User = Depends(require_permission(PermissionCode.SOCIAL_POSTS_IMPORT)),
    db: AsyncSession = Depends(get_db),
) -> SocialPostImportResponse:
    service = NewsIngestionService(db)
    created, deduped, items = await service.import_social_posts(
        payload, actor=actor, ip_address=get_client_ip(request)
    )
    return SocialPostImportResponse(
        created=created,
        deduplicated=deduped,
        items=[SocialPostRead.from_orm_model(item) for item in items],
    )
