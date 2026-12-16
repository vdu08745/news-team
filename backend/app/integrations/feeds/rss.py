import json
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any, Protocol
from urllib.parse import urljoin

from app.core.exceptions import ValidationAppError
from app.integrations.feeds.ssrf import (
    canonicalize_url,
    compute_content_hash,
    normalize_text,
    sha256_hex,
    truncate_excerpt,
)


@dataclass(slots=True)
class FetchedArticleItem:
    external_id: str | None
    canonical_url: str
    url_hash: str
    content_hash: str
    title: str
    excerpt: str | None
    author: str | None
    language: str | None
    image_url: str | None
    published_at: datetime | None
    raw_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class ParsedFeed:
    feed_format: str
    title: str | None
    items: list[FetchedArticleItem]


class FeedAdapter(Protocol):
    def parse(self, payload: bytes, *, source_url: str) -> list[FetchedArticleItem]: ...


# "+07" / "+7" / "+07:00" offsets (common in Vietnamese feeds) are mis-read by
# email.utils as minutes, so normalize them to the RFC 822 "+0700" form first.
_SHORT_TZ_RE = re.compile(r"([+-])(\d{1,2})(?::?(\d{2}))?$")
_BARE_AMPERSAND_RE = re.compile(rb"&(?!(?:[A-Za-z][A-Za-z0-9]{1,31}|#\d{1,7}|#x[0-9A-Fa-f]{1,6});)")
_IMG_SRC_RE = re.compile(r"""<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']""", re.IGNORECASE)


def _normalize_rfc822_offset(value: str) -> str:
    match = _SHORT_TZ_RE.search(value)
    if not match or " " not in value:
        return value
    sign, hours, minutes = match.group(1), match.group(2), match.group(3) or "00"
    return f"{value[: match.start()]}{sign}{int(hours):02d}{minutes}"


def parse_datetime_flexible(raw: str | None) -> datetime | None:
    if not raw:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    try:
        dt = parsedate_to_datetime(_normalize_rfc822_offset(cleaned))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.astimezone(UTC)
    except (TypeError, ValueError, IndexError):
        pass
    try:
        normalized = cleaned.replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.astimezone(UTC)
    except ValueError:
        return None


def _local_name(tag: str) -> str:
    if "}" in tag:
        return tag.split("}", 1)[1].lower()
    if ":" in tag:
        return tag.split(":", 1)[1].lower()
    return tag.lower()


def _child_text(element: ET.Element, *names: str) -> str | None:
    targets = {name.lower() for name in names}
    for child in element:
        if _local_name(child.tag) in targets:
            text = "".join(child.itertext()).strip()
            if text:
                return text
    return None


def _extract_rss_image(item: ET.Element, base_url: str) -> str | None:
    for child in item:
        lname = _local_name(child.tag)
        if lname in {"thumbnail", "content", "enclosure"}:
            url_attr = child.attrib.get("url")
            media_type = (child.attrib.get("type") or "").lower()
            if url_attr and (lname != "enclosure" or media_type.startswith("image/") or not media_type):
                return urljoin(base_url, url_attr.strip())
    return None


def _first_img_src(raw_html: str | None, base_url: str) -> str | None:
    """Return the first <img src> embedded in an HTML description, if any."""
    if not raw_html:
        return None
    match = _IMG_SRC_RE.search(raw_html)
    if not match:
        return None
    src = match.group(1).strip().replace("&amp;", "&")
    if not src or src.startswith("data:"):
        return None
    return urljoin(base_url, src)


def _parse_xml_lenient(payload: bytes) -> ET.Element:
    """Parse XML; on failure retry once after escaping bare '&' (a common feed defect)."""
    try:
        return ET.fromstring(payload)
    except ET.ParseError:
        repaired = _BARE_AMPERSAND_RE.sub(b"&amp;", payload)
        if repaired == payload:
            raise
        return ET.fromstring(repaired)


def reject_unsafe_xml(payload: bytes) -> None:
    head = payload[:4096].upper()
    if b"<!DOCTYPE" in head or b"<!ENTITY" in head:
        raise ValidationAppError(
            message="XML feed with DOCTYPE/ENTITY declarations is rejected",
            code="UNSAFE_XML_FEED",
        )


def _extract_atom_link(entry: ET.Element, base_url: str) -> str | None:
    fallback: str | None = None
    for child in entry:
        if _local_name(child.tag) != "link":
            continue
        href = (child.attrib.get("href") or "").strip()
        if not href:
            continue
        rel = (child.attrib.get("rel") or "alternate").lower()
        resolved = urljoin(base_url, href)
        if rel == "alternate":
            return resolved
        if fallback is None:
            fallback = resolved
    return fallback


class RSSFeedAdapter:
    """Parser for RSS 2.0 and Atom XML feeds with XXE guard and 500-char excerpt cap."""

    def parse(self, payload: bytes, *, source_url: str) -> list[FetchedArticleItem]:
        return self.parse_feed(payload, source_url=source_url).items

    def parse_feed(self, payload: bytes, *, source_url: str) -> ParsedFeed:
        reject_unsafe_xml(payload)

        try:
            root = _parse_xml_lenient(payload)
        except ET.ParseError as exc:
            raise ValidationAppError(
                message=f"Invalid RSS/Atom XML feed: {exc}",
                code="INVALID_FEED_XML",
            ) from exc

        root_name = _local_name(root.tag)
        if root_name in {"rss", "rdf"}:
            channel = next(
                (child for child in root if _local_name(child.tag) == "channel"),
                None,
            )
            title = _child_text(channel, "title") if channel is not None else None
            return ParsedFeed(
                feed_format="rdf" if root_name == "rdf" else "rss",
                title=normalize_text(title) or None,
                items=self._parse_rss(root, source_url=source_url),
            )
        if root_name == "feed":
            return ParsedFeed(
                feed_format="atom",
                title=normalize_text(_child_text(root, "title")) or None,
                items=self._parse_atom(root, source_url=source_url),
            )
        raise ValidationAppError(
            message=f"Unsupported XML feed root element '{root_name}'",
            code="UNSUPPORTED_FEED_FORMAT",
        )

    def _parse_rss(self, root: ET.Element, *, source_url: str) -> list[FetchedArticleItem]:
        channel = next(
            (child for child in root if _local_name(child.tag) == "channel"),
            root,
        )
        feed_lang = _child_text(channel, "language")
        items: list[FetchedArticleItem] = []

        # RSS 2.0 nests <item> inside <channel>; RSS 1.0 (RDF) places them beside it.
        containers = [channel] if channel is root else [channel, root]
        item_elems = [
            elem
            for container in containers
            for elem in container
            if _local_name(elem.tag) == "item"
        ]

        for elem in item_elems:
            raw_title = _child_text(elem, "title")
            raw_link = _child_text(elem, "link")
            if not raw_title or not raw_link:
                continue

            title = normalize_text(raw_title)
            canonical = canonicalize_url(urljoin(source_url, raw_link))
            raw_desc = _child_text(elem, "description", "summary", "encoded")
            excerpt = truncate_excerpt(raw_desc, max_chars=500)
            author = normalize_text(_child_text(elem, "creator", "author")) or None
            external_id = _child_text(elem, "guid", "id")
            published_at = parse_datetime_flexible(
                _child_text(elem, "pubdate", "published", "date")
            )
            categories = [
                normalize_text("".join(c.itertext()))
                for c in elem
                if _local_name(c.tag) == "category" and "".join(c.itertext()).strip()
            ]
            items.append(
                FetchedArticleItem(
                    external_id=external_id[:255] if external_id else None,
                    canonical_url=canonical,
                    url_hash=sha256_hex(canonical),
                    content_hash=compute_content_hash(title, excerpt),
                    title=title,
                    excerpt=excerpt,
                    author=author[:160] if author else None,
                    language=feed_lang[:16] if feed_lang else None,
                    image_url=_extract_rss_image(elem, source_url)
                    or _first_img_src(raw_desc, source_url),
                    published_at=published_at,
                    raw_metadata={"categories": categories, "feed_format": "rss"},
                )
            )
        return items

    def _parse_atom(self, root: ET.Element, *, source_url: str) -> list[FetchedArticleItem]:
        feed_lang = root.attrib.get("{http://www.w3.org/XML/1998/namespace}lang")
        items: list[FetchedArticleItem] = []

        for elem in root:
            if _local_name(elem.tag) != "entry":
                continue
            raw_title = _child_text(elem, "title")
            raw_link = _extract_atom_link(elem, source_url)
            if not raw_title or not raw_link:
                continue

            title = normalize_text(raw_title)
            canonical = canonicalize_url(raw_link)
            raw_desc = _child_text(elem, "summary", "content")
            excerpt = truncate_excerpt(raw_desc, max_chars=500)

            author_elem = next(
                (c for c in elem if _local_name(c.tag) == "author"), None
            )
            author = (
                normalize_text(_child_text(author_elem, "name"))
                if author_elem is not None
                else None
            )
            external_id = _child_text(elem, "id")
            published_at = parse_datetime_flexible(
                _child_text(elem, "published", "updated")
            )
            categories = [
                c.attrib.get("term", "").strip()
                for c in elem
                if _local_name(c.tag) == "category" and c.attrib.get("term")
            ]
            items.append(
                FetchedArticleItem(
                    external_id=external_id[:255] if external_id else None,
                    canonical_url=canonical,
                    url_hash=sha256_hex(canonical),
                    content_hash=compute_content_hash(title, excerpt),
                    title=title,
                    excerpt=excerpt,
                    author=author[:160] if author else None,
                    language=feed_lang[:16] if feed_lang else None,
                    image_url=_extract_rss_image(elem, source_url)
                    or _first_img_src(raw_desc, source_url),
                    published_at=published_at,
                    raw_metadata={"categories": categories, "feed_format": "atom"},
                )
            )
        return items


class WebsiteAPIFeedAdapter:
    """Parser for permitted JSON website API feeds."""

    def parse(self, payload: bytes, *, source_url: str) -> list[FetchedArticleItem]:
        try:
            decoded = json.loads(payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValidationAppError(
                message=f"Invalid JSON feed payload: {exc}",
                code="INVALID_FEED_JSON",
            ) from exc

        if isinstance(decoded, list):
            raw_items = decoded
        elif isinstance(decoded, dict):
            raw_items = (
                decoded.get("items")
                or decoded.get("articles")
                or decoded.get("results")
                or []
            )
        else:
            raw_items = []

        items: list[FetchedArticleItem] = []
        for entry in raw_items:
            if not isinstance(entry, dict):
                continue
            raw_title = entry.get("title")
            raw_url = entry.get("url") or entry.get("link") or entry.get("canonical_url")
            if not isinstance(raw_title, str) or not isinstance(raw_url, str):
                continue
            title = normalize_text(raw_title)
            if not title:
                continue
            canonical = canonicalize_url(urljoin(source_url, raw_url))
            excerpt = truncate_excerpt(
                entry.get("excerpt")
                or entry.get("summary")
                or entry.get("description"),
                max_chars=500,
            )
            author_val = entry.get("author")
            author = normalize_text(author_val) if isinstance(author_val, str) else None
            lang_val = entry.get("language")
            image_val = entry.get("image_url") or entry.get("thumbnail")
            ext_id = entry.get("id") or entry.get("external_id")
            tags = entry.get("tags") or entry.get("categories") or []
            items.append(
                FetchedArticleItem(
                    external_id=str(ext_id)[:255] if ext_id is not None else None,
                    canonical_url=canonical,
                    url_hash=sha256_hex(canonical),
                    content_hash=compute_content_hash(title, excerpt),
                    title=title,
                    excerpt=excerpt,
                    author=author[:160] if author else None,
                    language=str(lang_val)[:16] if isinstance(lang_val, str) else None,
                    image_url=str(image_val) if isinstance(image_val, str) else None,
                    published_at=parse_datetime_flexible(
                        str(entry.get("published_at") or entry.get("published") or "")
                    ),
                    raw_metadata={
                        "categories": tags if isinstance(tags, list) else [],
                        "feed_format": "json_api",
                    },
                )
            )
        return items
