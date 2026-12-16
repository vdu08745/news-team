import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol

from app.core.exceptions import ValidationAppError
from app.integrations.feeds.rss import parse_datetime_flexible
from app.integrations.feeds.ssrf import (
    SourceAuthError,
    SourceUnsupportedError,
    canonicalize_url,
    truncate_excerpt,
)


@dataclass(slots=True)
class FetchedSocialPostItem:
    platform: str
    external_post_id: str
    post_url: str
    author_handle: str
    text_excerpt: str | None
    media_thumbnail_url: str | None = None
    engagement_metrics: dict[str, Any] = field(default_factory=dict)
    published_at: datetime | None = None


class SocialSourceAdapter(Protocol):
    def parse_payload(
        self, payload: bytes, *, default_platform: str
    ) -> list[FetchedSocialPostItem]: ...


def normalize_social_entry(
    entry: dict[str, Any], *, default_platform: str
) -> FetchedSocialPostItem:
    platform = str(entry.get("platform") or default_platform).strip().upper()
    external_post_id = str(
        entry.get("external_post_id") or entry.get("id") or ""
    ).strip()
    post_url = str(entry.get("post_url") or entry.get("url") or "").strip()
    author_handle = str(
        entry.get("author_handle") or entry.get("author") or ""
    ).strip()

    if not external_post_id or not post_url or not author_handle:
        raise ValidationAppError(
            message="Social post entry requires external_post_id, post_url, and author_handle",
            code="INVALID_SOCIAL_POST",
        )

    raw_metrics = entry.get("engagement_metrics") or {}
    metrics = {
        "views": int(raw_metrics.get("views", 0) or 0),
        "likes": int(raw_metrics.get("likes", 0) or 0),
        "comments": int(raw_metrics.get("comments", 0) or 0),
        "shares": int(raw_metrics.get("shares", 0) or 0),
    }

    return FetchedSocialPostItem(
        platform=platform[:40],
        external_post_id=external_post_id[:255],
        post_url=canonicalize_url(post_url),
        author_handle=author_handle[:160],
        text_excerpt=truncate_excerpt(
            entry.get("text_excerpt") or entry.get("text"),
            max_chars=1000,
        ),
        media_thumbnail_url=(
            str(entry["media_thumbnail_url"])
            if entry.get("media_thumbnail_url")
            else None
        ),
        engagement_metrics=metrics,
        published_at=parse_datetime_flexible(
            str(entry.get("published_at")) if entry.get("published_at") else None
        ),
    )


class AuthorizedSocialFeedAdapter:
    """Adapter for authorized social API / webhook feeds (no unauthorized scraping)."""

    def ensure_authorized(
        self, *, collection_method: str, auth_config: dict[str, Any] | None
    ) -> dict[str, str]:
        if collection_method == "MANUAL_IMPORT":
            raise SourceUnsupportedError(
                "MANUAL_IMPORT sources accept imported posts via API rather than outbound polling"
            )
        if not auth_config or not (
            auth_config.get("bearer_token") or auth_config.get("api_key")
        ):
            raise SourceAuthError(
                "Social source requires configured API credentials before polling"
            )
        headers: dict[str, str] = {}
        if auth_config.get("bearer_token"):
            headers["Authorization"] = f"Bearer {auth_config['bearer_token']}"
        elif auth_config.get("api_key"):
            header_name = str(auth_config.get("api_key_header") or "X-API-Key")
            headers[header_name] = str(auth_config["api_key"])
        return headers

    def parse_payload(
        self, payload: bytes, *, default_platform: str
    ) -> list[FetchedSocialPostItem]:
        try:
            decoded = json.loads(payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValidationAppError(
                message=f"Invalid social JSON feed: {exc}",
                code="INVALID_SOCIAL_FEED",
            ) from exc

        raw_items = (
            decoded
            if isinstance(decoded, list)
            else decoded.get("posts") or decoded.get("items") or []
            if isinstance(decoded, dict)
            else []
        )
        return [
            normalize_social_entry(item, default_platform=default_platform)
            for item in raw_items
            if isinstance(item, dict)
        ]
