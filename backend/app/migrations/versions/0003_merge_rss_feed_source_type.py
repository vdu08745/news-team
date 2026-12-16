"""Merge source_type RSS_FEED into NEWS_WEBSITE.

source_type now describes *who* a source is; *how* it is collected (RSS, sitemap,
API, manual) is already captured by collection_method.

Revision ID: 0003_merge_rss_feed_source_type
Revises: 0002_phase2_news_intelligence
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003_merge_rss_feed_source_type"
down_revision: str | Sequence[str] | None = "0002_phase2_news_intelligence"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "UPDATE news_sources SET source_type = 'NEWS_WEBSITE' WHERE source_type = 'RSS_FEED'"
    )


def downgrade() -> None:
    # Best-effort restore: website sources collected via RSS were most likely RSS_FEED.
    op.execute(
        "UPDATE news_sources SET source_type = 'RSS_FEED' "
        "WHERE source_type = 'NEWS_WEBSITE' AND collection_method = 'RSS'"
    )
