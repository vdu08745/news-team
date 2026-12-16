"""Phase 2 news intelligence: sources, collection runs, articles, social posts, events

Revision ID: 0002_phase2_news_intelligence
Revises: 0001_phase1_foundation
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

revision: str = "0002_phase2_news_intelligence"
down_revision: str | Sequence[str] | None = "0001_phase1_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    json_type = (
        postgresql.JSONB(astext_type=sa.Text()) if is_pg else sa.JSON()
    )
    vector_type = Vector(1536) if is_pg else sa.JSON()
    hash_type = sa.CHAR(length=64) if is_pg else sa.String(length=64)

    op.create_table(
        "news_sources",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("project_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("platform", sa.String(length=40), nullable=False),
        sa.Column("source_type", sa.String(length=40), nullable=False),
        sa.Column("collection_method", sa.String(length=40), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("polling_interval_sec", sa.Integer(), nullable=False, server_default="900"),
        sa.Column("access_status", sa.String(length=30), nullable=False, server_default="ACTIVE"),
        sa.Column(
            "reliability_score",
            sa.Numeric(precision=4, scale=3),
            nullable=False,
            server_default="0.500",
        ),
        sa.Column("auth_config_encrypted", sa.Text(), nullable=True),
        sa.Column("last_polled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_poll_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("consecutive_failures", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_news_sources_project_id_projects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_news_sources")),
    )
    op.create_index(
        "ix_news_sources_enabled_next_poll",
        "news_sources",
        ["enabled", "next_poll_at"],
        unique=False,
    )
    op.create_index(
        "ix_news_sources_project_type",
        "news_sources",
        ["project_id", "source_type"],
        unique=False,
    )

    op.create_table(
        "collection_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("items_fetched", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("items_created", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("items_deduplicated", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("celery_task_id", sa.String(length=100), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["source_id"],
            ["news_sources.id"],
            name=op.f("fk_collection_runs_source_id_news_sources"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_collection_runs")),
    )
    op.create_index(
        op.f("ix_collection_runs_source_id"),
        "collection_runs",
        ["source_id"],
        unique=False,
    )

    op.create_table(
        "articles",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("external_id", sa.String(length=255), nullable=True),
        sa.Column("canonical_url", sa.Text(), nullable=False),
        sa.Column("url_hash", hash_type, nullable=False),
        sa.Column("content_hash", hash_type, nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("excerpt", sa.String(length=500), nullable=True),
        sa.Column("ai_summary", sa.Text(), nullable=True),
        sa.Column("author", sa.String(length=160), nullable=True),
        sa.Column("language", sa.String(length=16), nullable=True),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("raw_metadata", json_type, nullable=False),
        sa.Column("embedding", vector_type, nullable=True),
        sa.Column("embedding_model", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["source_id"],
            ["news_sources.id"],
            name=op.f("fk_articles_source_id_news_sources"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_articles")),
        sa.UniqueConstraint("url_hash", name=op.f("uq_articles_url_hash")),
    )
    op.create_index(
        op.f("ix_articles_source_id"), "articles", ["source_id"], unique=False
    )
    op.create_index(
        op.f("ix_articles_content_hash"), "articles", ["content_hash"], unique=False
    )
    op.create_index(
        "ix_articles_published_at",
        "articles",
        [sa.desc("published_at")],
        unique=False,
    )

    op.create_table(
        "social_posts",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("platform", sa.String(length=40), nullable=False),
        sa.Column("external_post_id", sa.String(length=255), nullable=False),
        sa.Column("post_url", sa.Text(), nullable=False),
        sa.Column("author_handle", sa.String(length=160), nullable=False),
        sa.Column("text_excerpt", sa.String(length=1000), nullable=True),
        sa.Column("media_thumbnail_url", sa.Text(), nullable=True),
        sa.Column("engagement_metrics", json_type, nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("embedding", vector_type, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["source_id"],
            ["news_sources.id"],
            name=op.f("fk_social_posts_source_id_news_sources"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_social_posts")),
        sa.UniqueConstraint(
            "platform",
            "external_post_id",
            name="uq_social_posts_platform_external_id",
        ),
    )
    op.create_index(
        op.f("ix_social_posts_source_id"),
        "social_posts",
        ["source_id"],
        unique=False,
    )

    op.create_table(
        "events",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("project_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("category", sa.String(length=80), nullable=True),
        sa.Column("entities", json_type, nullable=False),
        sa.Column("first_detected_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("latest_updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "trend_score",
            sa.Numeric(precision=8, scale=4),
            nullable=False,
            server_default="0",
        ),
        sa.Column("trend_history", json_type, nullable=False),
        sa.Column(
            "verification_status",
            sa.String(length=30),
            nullable=False,
            server_default="UNVERIFIED",
        ),
        sa.Column("centroid_embedding", vector_type, nullable=True),
        sa.Column("article_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("social_post_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_events_project_id_projects"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_events")),
    )
    op.create_index(
        "ix_events_trend_score", "events", [sa.desc("trend_score")], unique=False
    )
    op.create_index(
        "ix_events_verification_updated",
        "events",
        ["verification_status", sa.desc("latest_updated_at")],
        unique=False,
    )

    op.create_table(
        "event_articles",
        sa.Column("event_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("article_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "similarity_score",
            sa.Numeric(precision=5, scale=4),
            nullable=False,
            server_default="1.0000",
        ),
        sa.Column("added_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["article_id"],
            ["articles.id"],
            name=op.f("fk_event_articles_article_id_articles"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name=op.f("fk_event_articles_event_id_events"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("event_id", "article_id", name=op.f("pk_event_articles")),
    )

    op.create_table(
        "event_social_posts",
        sa.Column("event_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("social_post_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column(
            "similarity_score",
            sa.Numeric(precision=5, scale=4),
            nullable=False,
            server_default="1.0000",
        ),
        sa.Column("added_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name=op.f("fk_event_social_posts_event_id_events"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["social_post_id"],
            ["social_posts.id"],
            name=op.f("fk_event_social_posts_social_post_id_social_posts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "event_id", "social_post_id", name=op.f("pk_event_social_posts")
        ),
    )

    if is_pg:
        op.execute(
            "CREATE INDEX ix_articles_embedding_hnsw "
            "ON articles USING hnsw (embedding vector_cosine_ops);"
        )
        op.execute(
            "CREATE INDEX ix_social_posts_embedding_hnsw "
            "ON social_posts USING hnsw (embedding vector_cosine_ops);"
        )
        op.execute(
            "CREATE INDEX ix_events_centroid_hnsw "
            "ON events USING hnsw (centroid_embedding vector_cosine_ops);"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_events_centroid_hnsw;")
        op.execute("DROP INDEX IF EXISTS ix_social_posts_embedding_hnsw;")
        op.execute("DROP INDEX IF EXISTS ix_articles_embedding_hnsw;")

    op.drop_table("event_social_posts")
    op.drop_table("event_articles")
    op.drop_index("ix_events_verification_updated", table_name="events")
    op.drop_index("ix_events_trend_score", table_name="events")
    op.drop_table("events")
    op.drop_index(op.f("ix_social_posts_source_id"), table_name="social_posts")
    op.drop_table("social_posts")
    op.drop_index("ix_articles_published_at", table_name="articles")
    op.drop_index(op.f("ix_articles_content_hash"), table_name="articles")
    op.drop_index(op.f("ix_articles_source_id"), table_name="articles")
    op.drop_table("articles")
    op.drop_index(op.f("ix_collection_runs_source_id"), table_name="collection_runs")
    op.drop_table("collection_runs")
    op.drop_index("ix_news_sources_project_type", table_name="news_sources")
    op.drop_index("ix_news_sources_enabled_next_poll", table_name="news_sources")
    op.drop_table("news_sources")
