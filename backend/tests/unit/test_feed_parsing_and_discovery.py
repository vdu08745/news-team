from datetime import UTC, datetime, timedelta

import pytest

from app.integrations.feeds import (
    RSSFeedAdapter,
    SourceFetchError,
    parse_datetime_flexible,
    parse_page_metadata,
    parse_sitemap,
)
from app.integrations.feeds.ssrf import normalize_text
from app.models.intelligence import CollectionMethod, SourcePlatform
from app.modules.sources.discovery import SourceDiscoveryService


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%S+07:00")


# --------------------------------------------------------------- RSS parsing


@pytest.mark.parametrize(
    ("raw", "expected_utc_hour"),
    [
        ("Wed, 16 Dec 2026 15:59:00 +07", 8),  # Kênh 14 style short offset
        ("Wed, 16 Dec 2026 15:59:00 +0700", 8),
        ("Wed, 16 Dec 2026 15:59:00 +07:00", 8),
        ("Wed, 16 Dec 2026 15:59:00 GMT", 15),
        ("2026-12-16T15:59:00+07:00", 8),
    ],
)
def test_parse_datetime_handles_vietnamese_short_offsets(raw: str, expected_utc_hour: int) -> None:
    parsed = parse_datetime_flexible(raw)
    assert parsed is not None
    assert parsed.tzinfo is not None
    assert parsed.hour == expected_utc_hour
    assert parsed.minute == 59


def test_normalize_text_unescapes_double_escaped_entities() -> None:
    assert normalize_text("thông báo &amp;apos;lạ&amp;apos;") == "thông báo 'lạ'"
    assert normalize_text("Tom &amp; Jerry") == "Tom & Jerry"


def test_rss_extracts_image_from_description_and_feed_title() -> None:
    xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Star | Example</title>
      <item>
        <title><![CDATA[Sao Viet ra mat MV]]></title>
        <link>https://news.example.vn/sao-viet.chn</link>
        <description><![CDATA[<a href="x"><img src="https://cdn.example.vn/a.jpg?w=1&amp;h=2"></a> Mo ta ngan.]]></description>
        <pubDate>Wed, 16 Dec 2026 15:59:00 +07</pubDate>
      </item>
    </channel></rss>"""
    feed = RSSFeedAdapter().parse_feed(xml, source_url="https://news.example.vn/rss/star.rss")
    assert feed.title == "Star | Example"
    assert feed.feed_format == "rss"
    item = feed.items[0]
    assert item.image_url == "https://cdn.example.vn/a.jpg?w=1&h=2"
    assert item.excerpt == "Mo ta ngan."
    assert item.published_at == datetime(2026, 12, 16, 8, 59, tzinfo=UTC)


def test_rdf_feed_items_outside_channel_are_parsed() -> None:
    xml = b"""<?xml version="1.0"?>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
      <channel rdf:about="https://ex.com"><title>RDF Feed</title><link>https://ex.com</link></channel>
      <item rdf:about="https://ex.com/a"><title>A</title><link>https://ex.com/a</link></item>
      <item rdf:about="https://ex.com/b"><title>B</title><link>https://ex.com/b</link></item>
    </rdf:RDF>"""
    feed = RSSFeedAdapter().parse_feed(xml, source_url="https://ex.com/rss")
    assert feed.feed_format == "rdf"
    assert [i.title for i in feed.items] == ["A", "B"]


def test_feed_with_bare_ampersand_is_repaired() -> None:
    xml = (
        b"<rss><channel><item><title>Tom & Jerry &amp; friends</title>"
        b"<link>https://ex.com/b?x=1&y=2</link></item></channel></rss>"
    )
    items = RSSFeedAdapter().parse(xml, source_url="https://ex.com/rss")
    assert len(items) == 1
    assert items[0].title == "Tom & Jerry & friends"


# ------------------------------------------------------- sitemap & HTML meta


def test_parse_news_sitemap_and_index() -> None:
    urlset = b"""<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
            xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
            xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
      <url>
        <loc>https://ex.vn/bai-1.html</loc>
        <lastmod>2026-12-16T16:06:51+07:00</lastmod>
        <news:news><news:title>Bai mot</news:title>
          <news:publication_date>2026-12-16T15:00:00+07:00</news:publication_date></news:news>
        <image:image><image:loc>https://cdn.ex.vn/1.jpg</image:loc></image:image>
      </url>
      <url><loc>https://ex.vn/bai-2.html</loc><lastmod>2026-12-16T12:00:00+07:00</lastmod></url>
      <url><loc>not-a-url</loc></url>
    </urlset>"""
    parsed = parse_sitemap(urlset)
    assert parsed.kind == "urlset"
    assert len(parsed.entries) == 2
    first = parsed.entries[0]
    assert first.news_title == "Bai mot"
    assert first.image_url == "https://cdn.ex.vn/1.jpg"
    assert first.best_timestamp == datetime(2026, 12, 16, 8, 0, tzinfo=UTC)
    assert parsed.entries[1].news_title is None

    index = b"""<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sitemap><loc>https://ex.vn/sitemap-news.xml</loc></sitemap>
      <sitemap><loc>https://ex.vn/sitemap-category.xml</loc></sitemap>
    </sitemapindex>"""
    parsed_index = parse_sitemap(index)
    assert parsed_index.kind == "index"
    assert parsed_index.child_sitemaps == [
        "https://ex.vn/sitemap-news.xml",
        "https://ex.vn/sitemap-category.xml",
    ]


def test_parse_page_metadata_reads_feed_links_and_opengraph() -> None:
    html = """<!DOCTYPE html><html lang="vi"><head>
      <title>Fallback title</title>
      <meta property="og:title" content="Tiêu đề &amp; bài viết">
      <meta property="og:description" content="Mô tả ngắn">
      <meta property="og:image" content="/img/a.jpg">
      <meta property="og:site_name" content="Example News">
      <meta property="article:published_time" content="2026-12-16T15:00:00+07:00">
      <link rel="alternate" type="application/rss+xml" href="/rss/home.rss" title="Trang chủ">
      <link rel="canonical" href="https://ex.vn/bai-1.html">
    </head><body><p>Article body is never read.</p></body></html>""".encode()
    meta = parse_page_metadata(html, base_url="https://ex.vn/bai-1.html?utm_source=x")
    assert meta.title == "Tiêu đề & bài viết"
    assert meta.description == "Mô tả ngắn"
    assert meta.image_url == "https://ex.vn/img/a.jpg"
    assert meta.site_name == "Example News"
    assert meta.language == "vi"
    assert meta.canonical_url == "https://ex.vn/bai-1.html"
    assert [link.url for link in meta.feed_links] == ["https://ex.vn/rss/home.rss"]
    assert meta.feed_links[0].title == "Trang chủ"


# ---------------------------------------------------------------- discovery


def _recent_rss(title: str = "Giải trí") -> bytes:
    now = datetime.now(UTC)
    items = "".join(
        f"<item><title>Tin {i}</title><link>https://ex.vn/tin-{i}.html</link>"
        f"<pubDate>{(now - timedelta(minutes=10 * i)).strftime('%a, %d %b %Y %H:%M:%S +0000')}"
        "</pubDate></item>"
        for i in range(6)
    )
    return f"<rss><channel><title>{title}</title>{items}</channel></rss>".encode()


def _fake_fetcher(routes: dict[str, tuple[bytes, str]]):
    calls: list[str] = []

    async def fetch(url: str, _headers: dict[str, str]):
        calls.append(url)
        if url not in routes:
            raise SourceFetchError(code="SOURCE_HTTP_ERROR", message="HTTP 404", status_code=502)
        body, ctype = routes[url]
        return url, body, ctype

    return fetch, calls


@pytest.mark.parametrize(
    ("url", "platform"),
    [
        ("https://www.facebook.com/yannews", SourcePlatform.FACEBOOK),
        ("https://www.tiktok.com/@theanh28.showbiz", SourcePlatform.TIKTOK),
        ("https://x.com/somebody", SourcePlatform.X),
    ],
)
async def test_discovery_social_profiles_are_manual_import_without_fetching(
    url: str, platform: SourcePlatform
) -> None:
    fetch, calls = _fake_fetcher({})
    result = await SourceDiscoveryService(fetcher=fetch).discover(url)
    assert calls == []
    assert len(result.candidates) == 1
    cand = result.candidates[0]
    assert cand.kind == "SOCIAL"
    assert cand.platform == platform
    assert cand.collection_method == CollectionMethod.MANUAL_IMPORT
    assert cand.auto_collect is False
    assert cand.warnings


async def test_discovery_youtube_channel_maps_to_public_rss() -> None:
    fetch, _ = _fake_fetcher({})
    result = await SourceDiscoveryService(fetcher=fetch).discover(
        "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"
    )
    cand = result.candidates[0]
    assert cand.collection_method == CollectionMethod.RSS
    assert cand.url.endswith("channel_id=UCabcdefghijklmnopqrstuv")


async def test_discovery_finds_rss_via_link_alternate() -> None:
    home = b"""<!DOCTYPE html><html><head><meta property="og:site_name" content="https://ex.vn">
      <link rel="alternate" type="application/rss+xml" href="/rss/home.rss" title="Home">
      </head><body></body></html>"""
    fetch, _ = _fake_fetcher(
        {
            "https://ex.vn/": (home, "text/html"),
            "https://ex.vn/rss/home.rss": (_recent_rss("https://ex.vn"), "text/xml"),
        }
    )
    result = await SourceDiscoveryService(fetcher=fetch).discover("https://ex.vn/")
    assert len(result.candidates) == 1
    cand = result.candidates[0]
    assert cand.url == "https://ex.vn/rss/home.rss"
    assert cand.collection_method == CollectionMethod.RSS
    assert cand.item_count == 6
    assert cand.suggested_name == "ex.vn"  # URL-looking titles are not used as names
    assert len(cand.preview) == 5
    assert cand.polling_interval_sec == 600


async def test_discovery_falls_back_to_robots_sitemaps_and_filters_useless_ones() -> None:
    now = datetime.now(UTC)
    home = b"<!DOCTYPE html><html><head><title>Ex News</title></head><body></body></html>"
    robots = (
        b"User-agent: *\n"
        b"Sitemap: https://ex.vn/sitemap/sitemap-category.xml\n"
        b"Sitemap: https://ex.vn/sitemap/sitemap-article-20261216.xml\n"
        b"Sitemap: https://ex.vn/sitemap/cate/giai-tri.xml\n"
        b"Sitemap: https://ex.vn/sitemap/sitemap-news.xml\n"
    )
    entries = "".join(
        f"<url><loc>https://ex.vn/bai-{i}.html</loc><lastmod>{_iso(now - timedelta(minutes=i))}"
        "</lastmod></url>"
        for i in range(8)
    )
    sitemap = (
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{entries}</urlset>'
    ).encode()
    article = (
        b'<html><head><meta property="og:title" content="Tieu de that"></head><body></body></html>'
    )
    routes = {
        "https://ex.vn/giai-tri.html": (home, "text/html"),
        "https://ex.vn/robots.txt": (robots, "text/plain"),
        "https://ex.vn/sitemap/cate/giai-tri.xml": (sitemap, "application/xml"),
        "https://ex.vn/sitemap/sitemap-news.xml": (sitemap, "application/xml"),
        "https://ex.vn/sitemap/sitemap-category.xml": (sitemap, "application/xml"),
        "https://ex.vn/sitemap/sitemap-article-20261216.xml": (sitemap, "application/xml"),
    }
    routes.update({f"https://ex.vn/bai-{i}.html": (article, "text/html") for i in range(8)})
    fetch, calls = _fake_fetcher(routes)

    result = await SourceDiscoveryService(fetcher=fetch).discover("https://ex.vn/giai-tri.html")
    urls = [c.url for c in result.candidates]
    # category-path match ranks first; category-listing and date-rotated sitemaps are skipped
    assert urls == [
        "https://ex.vn/sitemap/cate/giai-tri.xml",
        "https://ex.vn/sitemap/sitemap-news.xml",
    ]
    assert "https://ex.vn/sitemap/sitemap-category.xml" not in calls
    assert "https://ex.vn/sitemap/sitemap-article-20261216.xml" not in calls
    first = result.candidates[0]
    assert first.collection_method == CollectionMethod.SITEMAP
    assert first.suggested_name == "Ex News – giai-tri"
    assert first.preview[0].title == "Tieu de that"  # enriched from og:title
    assert result.notes  # explains that the sitemap is used because there is no RSS


async def test_discovery_retries_then_falls_back_to_site_wide_sitemaps() -> None:
    from app.integrations.feeds import SourceTransientError

    now = datetime.now(UTC)
    sitemap = (
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(
            f"<url><loc>https://ex.vn/b-{i}.html</loc><news:news xmlns:news="
            f'"http://www.google.com/schemas/sitemap-news/0.9"><news:title>T{i}</news:title>'
            f"<news:publication_date>{_iso(now)}</news:publication_date></news:news></url>"
            for i in range(3)
        )
        + "</urlset>"
    ).encode()
    page_attempts = 0

    async def fetch(url: str, _headers: dict[str, str]):
        nonlocal page_attempts
        if url == "https://ex.vn/doi-song.html":
            page_attempts += 1
            raise SourceTransientError("Timed out waiting for source response")
        if url == "https://ex.vn/robots.txt":
            return url, b"Sitemap: https://ex.vn/sitemap-news.xml\n", "text/plain"
        if url == "https://ex.vn/sitemap-news.xml":
            return url, sitemap, "application/xml"
        raise SourceFetchError(code="SOURCE_HTTP_ERROR", message="HTTP 404", status_code=502)

    result = await SourceDiscoveryService(fetcher=fetch).discover("https://ex.vn/doi-song.html")
    assert page_attempts == 2  # one retry
    assert [c.url for c in result.candidates] == ["https://ex.vn/sitemap-news.xml"]
    assert "did not respond" in result.notes[0]
