from datetime import datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator

from app.models.intelligence import (
    AccessStatus,
    CollectionMethod,
    CollectionRunStatus,
    SourcePlatform,
    SourceType,
)

# "RSS_FEED" was merged into NEWS_WEBSITE (the feed format lives in collection_method).
_LEGACY_SOURCE_TYPES = {"RSS_FEED": SourceType.NEWS_WEBSITE.value}


def normalize_legacy_source_type(value: Any) -> Any:
    if isinstance(value, str):
        return _LEGACY_SOURCE_TYPES.get(value.strip().upper(), value)
    return value


class NewsSourceCreate(BaseModel):
    project_id: UUID | None = None
    name: str = Field(min_length=2, max_length=160)
    url: HttpUrl
    platform: SourcePlatform
    source_type: SourceType
    collection_method: CollectionMethod = CollectionMethod.RSS
    enabled: bool = True
    polling_interval_sec: int = Field(default=900, ge=60, le=86400)
    reliability_score: Decimal = Field(
        default=Decimal("0.500"), ge=Decimal("0.000"), le=Decimal("1.000")
    )
    auth_config: dict[str, Any] | None = None

    _legacy_source_type = field_validator("source_type", mode="before")(
        normalize_legacy_source_type
    )

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Source name must be at least 2 characters")
        return cleaned


class NewsSourceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    url: HttpUrl | None = None
    platform: SourcePlatform | None = None
    source_type: SourceType | None = None
    collection_method: CollectionMethod | None = None
    enabled: bool | None = None
    polling_interval_sec: int | None = Field(default=None, ge=60, le=86400)
    access_status: AccessStatus | None = None
    reliability_score: Decimal | None = Field(
        default=None, ge=Decimal("0.000"), le=Decimal("1.000")
    )
    auth_config: dict[str, Any] | None = None

    _legacy_source_type = field_validator("source_type", mode="before")(
        normalize_legacy_source_type
    )


class NewsSourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID | None
    name: str
    url: str
    platform: str
    source_type: str
    collection_method: str
    enabled: bool
    polling_interval_sec: int
    access_status: str
    reliability_score: Decimal
    has_auth_config: bool = False
    last_polled_at: datetime | None
    next_poll_at: datetime | None
    consecutive_failures: int
    last_error: str | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_orm_model(cls, source: Any) -> "NewsSourceRead":
        return cls(
            id=source.id,
            project_id=source.project_id,
            name=source.name,
            url=source.url,
            platform=source.platform,
            source_type=source.source_type,
            collection_method=source.collection_method,
            enabled=source.enabled,
            polling_interval_sec=source.polling_interval_sec,
            access_status=source.access_status,
            reliability_score=source.reliability_score,
            has_auth_config=bool(source.auth_config_encrypted),
            last_polled_at=source.last_polled_at,
            next_poll_at=source.next_poll_at,
            consecutive_failures=source.consecutive_failures,
            last_error=source.last_error,
            created_at=source.created_at,
            updated_at=source.updated_at,
        )


class CollectionRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_id: UUID
    status: CollectionRunStatus | str
    started_at: datetime
    finished_at: datetime | None
    items_fetched: int
    items_created: int
    items_deduplicated: int
    error_message: str | None
    celery_task_id: str | None
    created_at: datetime


class SourcePollResponse(BaseModel):
    source_id: UUID
    mode: str
    queued: bool
    task_id: str | None = None
    run: CollectionRunRead | None = None


class SourceDiscoverRequest(BaseModel):
    url: HttpUrl


class DiscoveredPreviewItem(BaseModel):
    title: str
    url: str
    published_at: datetime | None = None
    image_url: str | None = None


class DiscoveredSourceCandidate(BaseModel):
    url: str
    kind: Literal["RSS", "ATOM", "RDF", "SITEMAP", "JSON_API", "SOCIAL"]
    title: str | None = None
    suggested_name: str
    platform: SourcePlatform
    source_type: SourceType
    collection_method: CollectionMethod
    polling_interval_sec: int = 900
    item_count: int = 0
    latest_published_at: datetime | None = None
    auto_collect: bool = True
    already_added: bool = False
    preview: list[DiscoveredPreviewItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class SourceDiscoverResponse(BaseModel):
    input_url: str
    site_name: str | None = None
    candidates: list[DiscoveredSourceCandidate] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
