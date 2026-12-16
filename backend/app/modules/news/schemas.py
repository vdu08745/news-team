from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.integrations.feeds.ssrf import truncate_excerpt
from app.models.intelligence import SourcePlatform


class ArticleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_id: UUID
    source_name: str | None = None
    external_id: str | None
    canonical_url: str
    url_hash: str
    content_hash: str
    title: str
    excerpt: str | None
    ai_summary: str | None
    author: str | None
    language: str | None
    image_url: str | None
    published_at: datetime | None
    fetched_at: datetime
    raw_metadata: dict[str, Any]
    embedding_model: str | None
    has_embedding: bool = False
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_orm_model(cls, article: Any) -> "ArticleRead":
        excerpt = truncate_excerpt(article.excerpt, max_chars=500)
        return cls(
            id=article.id,
            source_id=article.source_id,
            source_name=article.source.name if getattr(article, "source", None) else None,
            external_id=article.external_id,
            canonical_url=article.canonical_url,
            url_hash=article.url_hash,
            content_hash=article.content_hash,
            title=article.title,
            excerpt=excerpt,
            ai_summary=article.ai_summary,
            author=article.author,
            language=article.language,
            image_url=article.image_url,
            published_at=article.published_at,
            fetched_at=article.fetched_at,
            raw_metadata=article.raw_metadata or {},
            embedding_model=article.embedding_model,
            has_embedding=article.embedding is not None,
            created_at=article.created_at,
            updated_at=article.updated_at,
        )


class SocialPostRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_id: UUID
    source_name: str | None = None
    platform: str
    external_post_id: str
    post_url: str
    author_handle: str
    text_excerpt: str | None
    media_thumbnail_url: str | None
    engagement_metrics: dict[str, Any]
    published_at: datetime | None
    fetched_at: datetime
    has_embedding: bool = False
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_orm_model(cls, post: Any) -> "SocialPostRead":
        return cls(
            id=post.id,
            source_id=post.source_id,
            source_name=post.source.name if getattr(post, "source", None) else None,
            platform=post.platform,
            external_post_id=post.external_post_id,
            post_url=post.post_url,
            author_handle=post.author_handle,
            text_excerpt=post.text_excerpt,
            media_thumbnail_url=post.media_thumbnail_url,
            engagement_metrics=post.engagement_metrics or {},
            published_at=post.published_at,
            fetched_at=post.fetched_at,
            has_embedding=post.embedding is not None,
            created_at=post.created_at,
            updated_at=post.updated_at,
        )


class EngagementMetricsInput(BaseModel):
    views: int = Field(default=0, ge=0)
    likes: int = Field(default=0, ge=0)
    comments: int = Field(default=0, ge=0)
    shares: int = Field(default=0, ge=0)


class SocialPostImportItem(BaseModel):
    platform: SourcePlatform | None = None
    external_post_id: str = Field(min_length=1, max_length=255)
    post_url: HttpUrl
    author_handle: str = Field(min_length=1, max_length=160)
    text_excerpt: str | None = Field(default=None, max_length=1000)
    media_thumbnail_url: HttpUrl | None = None
    engagement_metrics: EngagementMetricsInput = Field(
        default_factory=EngagementMetricsInput
    )
    published_at: datetime | None = None


class SocialPostImportRequest(BaseModel):
    source_id: UUID
    posts: list[SocialPostImportItem] = Field(min_length=1, max_length=100)


class SocialPostImportResponse(BaseModel):
    created: int
    deduplicated: int
    items: list[SocialPostRead]
