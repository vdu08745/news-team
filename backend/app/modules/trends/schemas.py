from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class EventEntity(BaseModel):
    name: str
    type: str = "TOPIC"
    salience: float = 0.5


class TrendSnapshot(BaseModel):
    ts: str
    score: float
    count: int


class EventArticleItemRead(BaseModel):
    article_id: UUID
    source_id: UUID
    source_name: str | None = None
    title: str
    canonical_url: str
    excerpt: str | None
    published_at: datetime | None
    similarity_score: Decimal
    added_at: datetime


class EventSocialPostItemRead(BaseModel):
    social_post_id: UUID
    source_id: UUID
    source_name: str | None = None
    platform: str
    author_handle: str
    post_url: str
    text_excerpt: str | None
    engagement_metrics: dict[str, Any] = Field(default_factory=dict)
    published_at: datetime | None
    similarity_score: Decimal
    added_at: datetime


class EventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID | None
    title: str
    summary: str | None
    category: str | None
    entities: list[EventEntity] = Field(default_factory=list)
    first_detected_at: datetime
    latest_updated_at: datetime
    trend_score: Decimal
    verification_status: str
    article_count: int
    social_post_count: int
    created_at: datetime
    updated_at: datetime


class EventDetailRead(EventRead):
    trend_history: list[TrendSnapshot] = Field(default_factory=list)
    articles: list[EventArticleItemRead] = Field(default_factory=list)
    social_posts: list[EventSocialPostItemRead] = Field(default_factory=list)


class EventTimelineRead(BaseModel):
    event_id: UUID
    title: str
    verification_status: str
    trend_score: Decimal
    trend_history: list[TrendSnapshot] = Field(default_factory=list)
    timeline_items: list[dict[str, Any]] = Field(default_factory=list)


class ReclusterResponse(BaseModel):
    embedded_articles: int
    embedded_social_posts: int
    clustered_articles: int
    clustered_social_posts: int
    events_created: int
    events_updated: int
