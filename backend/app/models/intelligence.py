from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import (
    CreatedAtMixin,
    JSONBType,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VectorType,
    utcnow,
)


class SourcePlatform(StrEnum):
    WEB = "WEB"
    RSS = "RSS"
    TIKTOK = "TIKTOK"
    FACEBOOK = "FACEBOOK"
    X = "X"
    YOUTUBE = "YOUTUBE"


class SourceType(StrEnum):
    """Who the source is. *How* it is collected is CollectionMethod (RSS, SITEMAP, ...)."""

    NEWS_WEBSITE = "NEWS_WEBSITE"
    TIKTOK_ACCOUNT = "TIKTOK_ACCOUNT"
    FACEBOOK_PAGE = "FACEBOOK_PAGE"
    PUBLIC_FIGURE = "PUBLIC_FIGURE"
    KOL_KOC_ACCOUNT = "KOL_KOC_ACCOUNT"


class CollectionMethod(StrEnum):
    RSS = "RSS"
    OFFICIAL_API = "OFFICIAL_API"
    AUTHORIZED_INTEGRATION = "AUTHORIZED_INTEGRATION"
    SITEMAP = "SITEMAP"
    MANUAL_IMPORT = "MANUAL_IMPORT"


class AccessStatus(StrEnum):
    ACTIVE = "ACTIVE"
    RATE_LIMITED = "RATE_LIMITED"
    AUTH_REQUIRED = "AUTH_REQUIRED"
    DISABLED = "DISABLED"
    ERROR = "ERROR"
    UNSUPPORTED = "UNSUPPORTED"


class CollectionRunStatus(StrEnum):
    RUNNING = "RUNNING"
    SUCCESS = "SUCCESS"
    PARTIAL = "PARTIAL"
    FAILED = "FAILED"


class VerificationStatus(StrEnum):
    UNVERIFIED = "UNVERIFIED"
    CORROBORATED = "CORROBORATED"
    CONFIRMED = "CONFIRMED"
    DISPUTED = "DISPUTED"


class NewsSource(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "news_sources"
    __table_args__ = (
        Index("ix_news_sources_enabled_next_poll", "enabled", "next_poll_at"),
        Index("ix_news_sources_project_type", "project_id", "source_type"),
    )

    project_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    platform: Mapped[str] = mapped_column(String(40), nullable=False)
    source_type: Mapped[str] = mapped_column(String(40), nullable=False)
    collection_method: Mapped[str] = mapped_column(String(40), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    polling_interval_sec: Mapped[int] = mapped_column(Integer, nullable=False, default=900)
    access_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default=AccessStatus.ACTIVE.value
    )
    reliability_score: Mapped[Decimal] = mapped_column(
        Numeric(4, 3), nullable=False, default=Decimal("0.500")
    )
    auth_config_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_polled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    next_poll_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    consecutive_failures: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    collection_runs: Mapped[list["CollectionRun"]] = relationship(
        back_populates="source",
        cascade="all, delete-orphan",
    )
    articles: Mapped[list["Article"]] = relationship(back_populates="source")
    social_posts: Mapped[list["SocialPost"]] = relationship(back_populates="source")


class CollectionRun(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "collection_runs"

    source_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("news_sources.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    items_fetched: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    items_created: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    items_deduplicated: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    celery_task_id: Mapped[str | None] = mapped_column(String(100), nullable=True)

    source: Mapped["NewsSource"] = relationship(back_populates="collection_runs")


class Article(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "articles"
    __table_args__ = (
        Index("ix_articles_published_at", "published_at"),
    )

    source_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("news_sources.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    external_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    canonical_url: Mapped[str] = mapped_column(Text, nullable=False)
    url_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    excerpt: Mapped[str | None] = mapped_column(String(500), nullable=True)
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    author: Mapped[str | None] = mapped_column(String(160), nullable=True)
    language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    raw_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSONBType, nullable=False, default=dict
    )
    embedding: Mapped[list[float] | None] = mapped_column(VectorType, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(80), nullable=True)

    source: Mapped["NewsSource"] = relationship(back_populates="articles")
    event_links: Mapped[list["EventArticle"]] = relationship(
        back_populates="article",
        cascade="all, delete-orphan",
    )


class SocialPost(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "social_posts"
    __table_args__ = (
        UniqueConstraint(
            "platform", "external_post_id", name="uq_social_posts_platform_external_id"
        ),
    )

    source_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("news_sources.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    platform: Mapped[str] = mapped_column(String(40), nullable=False)
    external_post_id: Mapped[str] = mapped_column(String(255), nullable=False)
    post_url: Mapped[str] = mapped_column(Text, nullable=False)
    author_handle: Mapped[str] = mapped_column(String(160), nullable=False)
    text_excerpt: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    media_thumbnail_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    engagement_metrics: Mapped[dict[str, Any]] = mapped_column(
        JSONBType, nullable=False, default=dict
    )
    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    embedding: Mapped[list[float] | None] = mapped_column(VectorType, nullable=True)

    source: Mapped["NewsSource"] = relationship(back_populates="social_posts")
    event_links: Mapped[list["EventSocialPost"]] = relationship(
        back_populates="social_post",
        cascade="all, delete-orphan",
    )


class Event(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "events"
    __table_args__ = (
        Index("ix_events_trend_score", "trend_score"),
        Index(
            "ix_events_verification_updated",
            "verification_status",
            "latest_updated_at",
        ),
    )

    project_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    entities: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType, nullable=False, default=list
    )
    first_detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    latest_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )
    trend_score: Mapped[Decimal] = mapped_column(
        Numeric(8, 4), nullable=False, default=Decimal("0.0000")
    )
    trend_history: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType, nullable=False, default=list
    )
    verification_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default=VerificationStatus.UNVERIFIED.value
    )
    centroid_embedding: Mapped[list[float] | None] = mapped_column(
        VectorType, nullable=True
    )
    article_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    social_post_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    article_links: Mapped[list["EventArticle"]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )
    social_post_links: Mapped[list["EventSocialPost"]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )


class EventArticle(Base):
    __tablename__ = "event_articles"

    event_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        primary_key=True,
    )
    article_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("articles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    similarity_score: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False, default=Decimal("1.0000")
    )
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    event: Mapped["Event"] = relationship(back_populates="article_links")
    article: Mapped["Article"] = relationship(back_populates="event_links")


class EventSocialPost(Base):
    __tablename__ = "event_social_posts"

    event_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        primary_key=True,
    )
    social_post_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("social_posts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    similarity_score: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), nullable=False, default=Decimal("1.0000")
    )
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow
    )

    event: Mapped["Event"] = relationship(back_populates="social_post_links")
    social_post: Mapped["SocialPost"] = relationship(back_populates="event_links")
