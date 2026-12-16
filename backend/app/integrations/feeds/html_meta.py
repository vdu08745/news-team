"""Lightweight, dependency-free extraction of <head> metadata from HTML pages.

Used for RSS autodiscovery (``<link rel="alternate">``) and for reading
OpenGraph metadata (``og:title`` / ``og:description`` / ``og:image``) of
articles listed in sitemaps. Only metadata is extracted; article bodies are
never stored.
"""

from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import urljoin

from app.core.logging import get_logger
from app.integrations.feeds.ssrf import normalize_text

logger = get_logger(__name__)

_FEED_MIME_TYPES = frozenset(
    {
        "application/rss+xml",
        "application/atom+xml",
        "application/rdf+xml",
        "application/feed+json",
        "application/xml",
        "text/xml",
    }
)
_MAX_HTML_BYTES = 768 * 1024


@dataclass(slots=True)
class FeedLink:
    url: str
    title: str | None
    mime_type: str


@dataclass(slots=True)
class PageMetadata:
    title: str | None = None
    description: str | None = None
    image_url: str | None = None
    site_name: str | None = None
    published_time: str | None = None
    language: str | None = None
    canonical_url: str | None = None
    feed_links: list[FeedLink] = field(default_factory=list)


class _HeadParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.meta: dict[str, str] = {}
        self.links: list[FeedLink] = []
        self.canonical: str | None = None
        self.lang: str | None = None
        self.title_parts: list[str] = []
        self._in_title = False
        self.done = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.done:
            return
        attr = {k.lower(): (v or "") for k, v in attrs}
        if tag == "html" and attr.get("lang"):
            self.lang = attr["lang"].strip()[:16]
        elif tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = (attr.get("property") or attr.get("name") or "").strip().lower()
            content = attr.get("content", "").strip()
            if key and content and key not in self.meta:
                self.meta[key] = content
        elif tag == "link":
            rels = {r.strip().lower() for r in attr.get("rel", "").split()}
            href = attr.get("href", "").strip()
            if not href:
                return
            mime = attr.get("type", "").strip().lower()
            if "alternate" in rels and mime in _FEED_MIME_TYPES:
                self.links.append(
                    FeedLink(
                        url=urljoin(self.base_url, href),
                        title=normalize_text(attr.get("title")) or None,
                        mime_type=mime,
                    )
                )
            elif "canonical" in rels and self.canonical is None:
                self.canonical = urljoin(self.base_url, href)
        elif tag == "body":
            self.done = True

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        elif tag == "head":
            self.done = True

    def handle_data(self, data: str) -> None:
        if self._in_title and not self.done:
            self.title_parts.append(data)


def _decode_html(payload: bytes, content_type: str | None) -> str:
    charset = "utf-8"
    if content_type and "charset=" in content_type.lower():
        charset = content_type.lower().split("charset=", 1)[1].split(";")[0].strip() or "utf-8"
    try:
        return payload[:_MAX_HTML_BYTES].decode(charset, errors="replace")
    except LookupError:
        return payload[:_MAX_HTML_BYTES].decode("utf-8", errors="replace")


def parse_page_metadata(
    payload: bytes, *, base_url: str, content_type: str | None = None
) -> PageMetadata:
    parser = _HeadParser(base_url)
    try:
        parser.feed(_decode_html(payload, content_type))
        parser.close()
    except (AssertionError, ValueError) as exc:  # malformed HTML: keep what was collected
        logger.debug("html_meta_parse_partial", base_url=base_url, error=str(exc))

    meta = parser.meta
    image = meta.get("og:image") or meta.get("twitter:image")
    return PageMetadata(
        title=normalize_text(
            meta.get("og:title") or meta.get("twitter:title") or "".join(parser.title_parts)
        )
        or None,
        description=normalize_text(
            meta.get("og:description") or meta.get("description") or meta.get("twitter:description")
        )
        or None,
        image_url=urljoin(base_url, image) if image else None,
        site_name=normalize_text(meta.get("og:site_name")) or None,
        published_time=meta.get("article:published_time")
        or meta.get("pubdate")
        or meta.get("article:modified_time"),
        language=parser.lang or meta.get("og:locale"),
        canonical_url=parser.canonical,
        feed_links=parser.links,
    )


def looks_like_html(payload: bytes, content_type: str | None) -> bool:
    if content_type and "html" in content_type.lower():
        return True
    head = payload[:1024].lstrip().lower()
    return head.startswith((b"<!doctype html", b"<html"))
