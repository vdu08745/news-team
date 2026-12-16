"""Parser for XML sitemaps (sitemaps.org + Google News / Image extensions).

Many Vietnamese news sites (e.g. Znews, Ngôi Sao) publish no RSS feed but do
publish frequently-updated sitemaps. A sitemap only lists article URLs plus
timestamps (and sometimes ``news:title`` / ``image:loc``); titles that are
missing are later filled from each article page's OpenGraph metadata.
"""

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.core.exceptions import ValidationAppError
from app.integrations.feeds.rss import (
    _local_name,
    _parse_xml_lenient,
    parse_datetime_flexible,
    reject_unsafe_xml,
)
from app.integrations.feeds.ssrf import normalize_text


@dataclass(slots=True)
class SitemapEntry:
    url: str
    lastmod: datetime | None = None
    news_title: str | None = None
    news_published_at: datetime | None = None
    news_language: str | None = None
    image_url: str | None = None

    @property
    def best_timestamp(self) -> datetime | None:
        return self.news_published_at or self.lastmod


@dataclass(slots=True)
class ParsedSitemap:
    kind: Literal["urlset", "index"]
    entries: list[SitemapEntry] = field(default_factory=list)
    child_sitemaps: list[str] = field(default_factory=list)


def _text(elem: ET.Element) -> str:
    return "".join(elem.itertext()).strip()


def _parse_url_element(url_elem: ET.Element) -> SitemapEntry | None:
    entry = SitemapEntry(url="")
    for child in url_elem:
        name = _local_name(child.tag)
        if name == "loc":
            entry.url = _text(child)
        elif name == "lastmod":
            entry.lastmod = parse_datetime_flexible(_text(child))
        elif name == "news":
            for news_child in child.iter():
                news_name = _local_name(news_child.tag)
                if news_name == "title":
                    entry.news_title = normalize_text(_text(news_child)) or None
                elif news_name == "publication_date":
                    entry.news_published_at = parse_datetime_flexible(_text(news_child))
                elif news_name == "language":
                    entry.news_language = _text(news_child)[:16] or None
        elif name == "image" and entry.image_url is None:
            for img_child in child:
                if _local_name(img_child.tag) == "loc":
                    entry.image_url = _text(img_child) or None
                    break
    if not entry.url.startswith(("http://", "https://")):
        return None
    return entry


def is_sitemap_payload(payload: bytes) -> bool:
    head = payload[:2048].lower()
    return b"<urlset" in head or b"<sitemapindex" in head


def parse_sitemap(payload: bytes) -> ParsedSitemap:
    reject_unsafe_xml(payload)
    try:
        root = _parse_xml_lenient(payload)
    except ET.ParseError as exc:
        raise ValidationAppError(
            message=f"Invalid sitemap XML: {exc}", code="INVALID_SITEMAP_XML"
        ) from exc

    root_name = _local_name(root.tag)
    if root_name == "sitemapindex":
        children = [
            _text(loc)
            for sm in root
            if _local_name(sm.tag) == "sitemap"
            for loc in sm
            if _local_name(loc.tag) == "loc" and _text(loc)
        ]
        return ParsedSitemap(kind="index", child_sitemaps=children)

    if root_name != "urlset":
        raise ValidationAppError(
            message=f"Unsupported sitemap root element '{root_name}'",
            code="UNSUPPORTED_SITEMAP_FORMAT",
        )

    entries = [
        entry
        for url_elem in root
        if _local_name(url_elem.tag) == "url"
        and (entry := _parse_url_element(url_elem)) is not None
    ]
    return ParsedSitemap(kind="urlset", entries=entries)
