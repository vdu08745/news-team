from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
import pytest

from app.core.exceptions import ValidationAppError
from app.integrations.feeds import (
    RSSFeedAdapter,
    SSRFError,
    canonicalize_url,
    compute_content_hash,
    safe_fetch_bytes,
    truncate_excerpt,
    validate_outbound_url,
)
from app.modules.trends.scoring import compute_trend_score


def test_url_canonicalization_strips_tracking_and_fragments() -> None:
    url_a = "HTTPS://Example.COM:443/news/story/?utm_source=x&b=2&a=1&fbclid=abc#section"
    url_b = "https://example.com/news/story?a=1&b=2"
    assert canonicalize_url(url_a) == "https://example.com/news/story?a=1&b=2"
    assert canonicalize_url(url_a) == canonicalize_url(url_b)


@pytest.mark.parametrize(
    "bad_url",
    [
        "ftp://example.com/feed.xml",
        "http://user:pass@example.com/feed.xml",
        "http://localhost:8000/feed.xml",
        "http://127.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "http://service.internal/rss",
    ],
)
def test_ssrf_blocker_rejects_unsafe_urls(bad_url: str) -> None:
    with pytest.raises(SSRFError):
        validate_outbound_url(bad_url, resolver=lambda _h, _p: ["93.184.216.34"])


def test_ssrf_blocker_rejects_dns_resolving_to_private_ip() -> None:
    with pytest.raises(SSRFError):
        validate_outbound_url(
            "https://rebind.example.com/rss.xml",
            resolver=lambda _h, _p: ["192.168.1.10"],
        )


async def test_safe_fetch_bytes_blocks_redirect_to_loopback() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "feeds.example.com":
            return httpx.Response(
                302,
                headers={"Location": "http://127.0.0.1:8000/secret"},
            )
        return httpx.Response(200, text="should never reach")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport, follow_redirects=False) as client:
        with pytest.raises(SSRFError):
            await safe_fetch_bytes(
                "https://feeds.example.com/rss.xml",
                resolver=lambda host, _p: (
                    ["93.184.216.34"] if host == "feeds.example.com" else ["127.0.0.1"]
                ),
                client=client,
            )


def test_copyright_excerpt_truncation_and_content_hash() -> None:
    long_html = "<p>Breaking <b>news</b>: " + ("word " * 140) + "</p>"
    excerpt = truncate_excerpt(long_html, max_chars=500)
    assert excerpt is not None
    assert len(excerpt) <= 500
    assert "<p>" not in excerpt
    assert compute_content_hash("Hello   World", excerpt) == compute_content_hash(
        "hello world", excerpt
    )


def test_rss_and_atom_parsing_and_xxe_rejection() -> None:
    rss_xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>Tech Wire</title>
        <language>en</language>
        <item>
          <guid>art-1</guid>
          <title>AI Chip Export Rules Updated</title>
          <link>https://news.example.com/ai-chips?utm_source=rss</link>
          <description><![CDATA[<p>Regulators issued updated semiconductor export controls today.</p>]]></description>
          <pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>
    """
    items = RSSFeedAdapter().parse(rss_xml, source_url="https://news.example.com/rss.xml")
    assert len(items) == 1
    assert items[0].canonical_url == "https://news.example.com/ai-chips"
    assert items[0].excerpt == "Regulators issued updated semiconductor export controls today."

    xxe_xml = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss/>'
    with pytest.raises(ValidationAppError):
        RSSFeedAdapter().parse(xxe_xml, source_url="https://news.example.com/rss.xml")


def test_trend_scoring_rewards_diversity_velocity_and_decays_with_age() -> None:
    now = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
    hot_multi_source = compute_trend_score(
        now=now,
        latest_updated_at=now - timedelta(minutes=30),
        recent_6h_count=4,
        recent_24h_count=5,
        total_items=5,
        unique_source_count=3,
        avg_reliability=0.85,
        total_social_engagement=1500,
    )
    single_source_stale = compute_trend_score(
        now=now,
        latest_updated_at=now - timedelta(hours=48),
        recent_6h_count=0,
        recent_24h_count=0,
        total_items=1,
        unique_source_count=1,
        avg_reliability=0.5,
        total_social_engagement=0,
    )
    assert hot_multi_source > single_source_stale
    assert isinstance(hot_multi_source, Decimal)
