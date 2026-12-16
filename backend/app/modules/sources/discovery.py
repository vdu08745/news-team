"""Source discovery: turn any pasted URL into ready-to-save source candidates.

Given a homepage, category page, feed, sitemap, or social profile URL, this
service figures out *how* the platform can collect from it:

1. Social profiles (Facebook / TikTok / X / YouTube) are recognised by host and
   returned as ``MANUAL_IMPORT`` candidates (or YouTube's public RSS feed when a
   channel id is present). No request is made to the social platform.
2. Direct feeds / sitemaps are parsed and previewed.
3. HTML pages are scanned for ``<link rel="alternate">`` feeds; then common
   feed paths and the sitemaps declared in ``robots.txt`` are probed.

Every outbound request goes through ``safe_fetch_bytes`` (SSRF-validated per
redirect hop, size-capped). Nothing is persisted here.
"""

import asyncio
import re
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urljoin, urlparse

from app.core.config import get_settings
from app.core.exceptions import AppError, ValidationAppError
from app.core.logging import get_logger
from app.integrations.feeds import (
    RSSFeedAdapter,
    SourceTransientError,
    WebsiteAPIFeedAdapter,
    is_sitemap_payload,
    looks_like_html,
    parse_page_metadata,
    parse_sitemap,
    safe_fetch_bytes,
    validate_url_syntax,
)
from app.models.intelligence import CollectionMethod, SourcePlatform, SourceType
from app.modules.sources.schemas import (
    DiscoveredPreviewItem,
    DiscoveredSourceCandidate,
    SourceDiscoverResponse,
)

logger = get_logger(__name__)

FetcherFn = Callable[[str, dict[str, str]], Awaitable[tuple[str, bytes, str | None]]]

COMMON_FEED_PATHS = (
    "/rss",
    "/feed",
    "/rss.xml",
    "/feed.xml",
    "/rss.php",
    "/rss/rss.php",
    "/rss/home.rss",
    "/index.rss",
)
FALLBACK_SITEMAP_PATHS = ("/sitemap-news.xml", "/sitemap_news.xml", "/news-sitemap.xml")
MAX_PROBES = 16
STALE_AFTER = timedelta(hours=24)
# Sitemaps listing non-article pages (categories, tags, media) are never useful sources.
_NON_ARTICLE_SITEMAP_RE = re.compile(
    r"categor|/tags?[-_/.]|[-_]tags?\b|topic|author|image|video|static|[-_/]pages?\b"
)
# Date-stamped sitemaps (sitemap-article-20261216.xml, ...-2026-12-0.xml) rotate, so the
# URL stops receiving new articles; they make poor long-lived sources.
_ROTATING_SITEMAP_RE = re.compile(r"(19|20)\d{2}[-_]?(0[1-9]|1[0-2])")
MAX_CANDIDATES = 6
PREVIEW_ITEMS = 5
SITEMAP_PREVIEW_ENRICH = 3
PROBE_TIMEOUT_SEC = 8.0
PAGE_TIMEOUTS_SEC = (10.0, 8.0)  # first attempt, retry
DISCOVERY_BUDGET_SEC = 30.0  # hard cap for one discovery so the UI never hangs
_YT_CHANNEL_RE = re.compile(r"/channel/(UC[\w-]{20,})")
_SOCIAL_NOTE = (
    "{platform} does not offer an API for reading pages/accounts you do not own, "
    "and scraping violates its terms. Posts from this source must be imported "
    "manually (Competitors > import) or through a licensed data provider."
)


@dataclass(slots=True)
class _ProbeResult:
    candidate: DiscoveredSourceCandidate
    rank: int


def _path_tokens(url: str) -> set[str]:
    path = urlparse(url).path.lower()
    path = re.sub(r"\.(html?|chn|aspx?|php)$", "", path)
    return {t for t in re.split(r"[/_.]+", path) if len(t) >= 3 and not t.isdigit()}


def _suggest_interval(timestamps: list[datetime | None]) -> int:
    now = datetime.now(UTC)
    recent = [t for t in timestamps if t and now - t <= timedelta(hours=24)]
    if len(recent) >= 20:
        return 300
    if len(recent) >= 5:
        return 600
    if recent:
        return 900
    return 3600


def _latest(timestamps: list[datetime | None]) -> datetime | None:
    present = [t for t in timestamps if t is not None]
    return max(present) if present else None


def _humanize_host(url: str) -> str:
    host = (urlparse(url).hostname or "").removeprefix("www.").removeprefix("m.")
    return host or url


def _pick_name(url: str, *options: str | None) -> str:
    """First option that is a real name (not empty / not a bare URL), else the host."""
    for option in options:
        if option and not option.strip().lower().startswith(("http://", "https://")):
            return option.strip()[:160]
    return _humanize_host(url)


def _url_path(url: str) -> str:
    return urlparse(url).path.lower()


def _is_article_sitemap(url: str) -> bool:
    path = _url_path(url)
    return not (_NON_ARTICLE_SITEMAP_RE.search(path) or _ROTATING_SITEMAP_RE.search(path))


def _is_stale(latest: datetime | None) -> bool:
    return latest is None or datetime.now(UTC) - latest > STALE_AFTER


class SourceDiscoveryService:
    def __init__(self, *, fetcher: FetcherFn | None = None) -> None:
        settings = get_settings()
        self.headers = {"User-Agent": settings.ingestion_user_agent}
        self._fetcher = fetcher
        self._deadline = time.monotonic() + DISCOVERY_BUDGET_SEC
        self._budget_exhausted = False

    def _remaining(self) -> float:
        return self._deadline - time.monotonic()

    async def _fetch(
        self, url: str, *, timeout: float | None = None
    ) -> tuple[str, bytes, str | None]:
        if self._fetcher is not None:
            return await self._fetcher(url, self.headers)
        settings = get_settings()
        return await safe_fetch_bytes(
            url,
            headers=self.headers,
            timeout=timeout or min(settings.ingestion_http_timeout_sec, PROBE_TIMEOUT_SEC),
            max_bytes=settings.ingestion_max_response_bytes,
        )

    async def _fetch_page(self, url: str) -> tuple[str, bytes, str | None]:
        """Fetch the user-supplied URL with the full timeout and one retry on transient errors.

        Some publishers (e.g. znews.vn) occasionally stall a single request for >10s.
        """
        first, retry = PAGE_TIMEOUTS_SEC
        try:
            return await self._fetch(url, timeout=first)
        except SourceTransientError as exc:
            logger.info("discovery_page_retry", url=url, error=str(exc))
            await asyncio.sleep(0.5)
            return await self._fetch(url, timeout=retry)

    # ------------------------------------------------------------------ public

    async def discover(self, raw_url: str) -> SourceDiscoverResponse:
        self._deadline = time.monotonic() + DISCOVERY_BUDGET_SEC
        self._budget_exhausted = False
        cleaned, _host, _port = validate_url_syntax(raw_url)

        social = self._detect_social(cleaned)
        if social is not None:
            return SourceDiscoverResponse(
                input_url=cleaned,
                site_name=social.suggested_name,
                candidates=[social],
            )

        try:
            final_url, body, content_type = await self._fetch_page(cleaned)
        except AppError as exc:
            # The page itself did not respond, but site-wide feeds/sitemaps often still do.
            logger.info("discovery_page_unreachable", url=cleaned, error=exc.message)
            probe_urls = await self._collect_probe_urls(cleaned, [])
            candidates = await self._probe_all(probe_urls, site_name=_humanize_host(cleaned))
            if not candidates:
                raise ValidationAppError(
                    message=(
                        f"Could not open URL ({exc.message}) and no site-wide feed or "
                        "sitemap responded. The site may be temporarily slow; try again."
                    ),
                    code="SOURCE_DISCOVERY_FETCH_FAILED",
                ) from exc
            return SourceDiscoverResponse(
                input_url=cleaned,
                site_name=_humanize_host(cleaned),
                candidates=candidates,
                notes=[
                    (
                        f"The page did not respond ({exc.message}); showing feeds/sitemaps "
                        "found for the whole site instead."
                    )
                ],
            )

        direct = await self._candidate_from_payload(
            final_url, body, content_type, site_name=None
        )
        if direct is not None:
            return SourceDiscoverResponse(
                input_url=cleaned, site_name=_humanize_host(final_url), candidates=[direct]
            )

        if not looks_like_html(body, content_type):
            return SourceDiscoverResponse(
                input_url=cleaned,
                site_name=_humanize_host(final_url),
                candidates=[],
                notes=["The URL returned neither a web page, a feed, nor a sitemap."],
            )

        meta = parse_page_metadata(body, base_url=final_url, content_type=content_type)
        site_name = _pick_name(final_url, meta.site_name, meta.title)
        probe_urls = await self._collect_probe_urls(final_url, meta.feed_links)
        candidates = await self._probe_all(probe_urls, site_name=site_name)

        notes: list[str] = []
        if self._budget_exhausted:
            notes.append(
                "The site responded slowly, so some checks did not finish in time. "
                "Try detecting again to see more options."
            )
        if not candidates and not self._budget_exhausted:
            notes.append(
                "No RSS feed or sitemap could be found for this site. You can still add it "
                "manually if you know its feed URL."
            )
        elif all(c.collection_method == CollectionMethod.SITEMAP for c in candidates):
            notes.append(
                "This site publishes no RSS feed; its sitemap will be used. Titles and "
                "summaries are read from each new article's metadata when collecting."
            )
        return SourceDiscoverResponse(
            input_url=cleaned, site_name=site_name, candidates=candidates, notes=notes
        )

    # ----------------------------------------------------------------- social

    def _detect_social(self, url: str) -> DiscoveredSourceCandidate | None:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower().removeprefix("www.").removeprefix("m.")
        segments = [s for s in parsed.path.split("/") if s]
        handle = segments[0] if segments else ""

        if host in {"facebook.com", "fb.com", "web.facebook.com", "fb.watch"}:
            return self._social_candidate(
                url, SourcePlatform.FACEBOOK, SourceType.FACEBOOK_PAGE, handle, "Facebook"
            )
        if host.endswith("tiktok.com"):
            return self._social_candidate(
                url, SourcePlatform.TIKTOK, SourceType.TIKTOK_ACCOUNT, handle, "TikTok"
            )
        if host in {"x.com", "twitter.com"}:
            return self._social_candidate(
                url, SourcePlatform.X, SourceType.PUBLIC_FIGURE, handle, "X (Twitter)"
            )
        if host in {"youtube.com", "youtu.be"}:
            match = _YT_CHANNEL_RE.search(parsed.path)
            if match:
                feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={match.group(1)}"
                return DiscoveredSourceCandidate(
                    url=feed_url,
                    kind="RSS",
                    title=None,
                    suggested_name=f"YouTube {match.group(1)}",
                    platform=SourcePlatform.YOUTUBE,
                    source_type=SourceType.KOL_KOC_ACCOUNT,
                    collection_method=CollectionMethod.RSS,
                    polling_interval_sec=1800,
                    auto_collect=True,
                    warnings=["Uses YouTube's public channel RSS feed (latest 15 videos)."],
                )
            return self._social_candidate(
                url, SourcePlatform.YOUTUBE, SourceType.KOL_KOC_ACCOUNT, handle, "YouTube"
            )
        return None

    @staticmethod
    def _social_candidate(
        url: str,
        platform: SourcePlatform,
        source_type: SourceType,
        handle: str,
        label: str,
    ) -> DiscoveredSourceCandidate:
        name = handle.lstrip("@") or label
        return DiscoveredSourceCandidate(
            url=url,
            kind="SOCIAL",
            title=None,
            suggested_name=name,
            platform=platform,
            source_type=source_type,
            collection_method=CollectionMethod.MANUAL_IMPORT,
            polling_interval_sec=3600,
            auto_collect=False,
            warnings=[_SOCIAL_NOTE.format(platform=label)],
        )

    # --------------------------------------------------------------- probing

    async def _collect_probe_urls(self, page_url: str, feed_links: list) -> list[tuple[str, int]]:
        """Return (url, rank) pairs to probe; lower rank = better candidate."""
        origin = f"{urlparse(page_url).scheme}://{urlparse(page_url).netloc}"
        tokens = _path_tokens(page_url)
        probes: list[tuple[str, int]] = []

        for link in feed_links[:5]:
            probes.append((link.url, 0))
        if not feed_links:
            probes.extend((urljoin(origin, p), 2) for p in COMMON_FEED_PATHS)

        robots_sitemaps: list[str] = []
        try:
            _u, robots, _ct = await self._fetch(urljoin(origin, "/robots.txt"))
            for line in robots.decode("utf-8", errors="replace").splitlines():
                if line.lower().startswith("sitemap:"):
                    sm_url = line.split(":", 1)[1].strip()
                    if sm_url.startswith(("http://", "https://")):
                        robots_sitemaps.append(sm_url)
        except AppError as exc:
            logger.info("discovery_robots_unavailable", origin=origin, error=str(exc))

        def sitemap_rank(sm_url: str) -> int:
            lowered = _url_path(sm_url)
            if tokens and any(t in lowered for t in tokens):
                return 1
            if "news" in lowered:
                return 3
            return 5

        robots_sitemaps = [u for u in robots_sitemaps if _is_article_sitemap(u)]
        ranked = sorted(robots_sitemaps, key=sitemap_rank)
        probes.extend((u, sitemap_rank(u)) for u in ranked[:6])
        if not robots_sitemaps:
            probes.extend((urljoin(origin, p), 4) for p in FALLBACK_SITEMAP_PATHS)

        seen: set[str] = set()
        unique: list[tuple[str, int]] = []
        for url, rank in probes:
            if url not in seen:
                seen.add(url)
                unique.append((url, rank))
        return unique[:MAX_PROBES]

    async def _probe_all(
        self, probes: list[tuple[str, int]], *, site_name: str
    ) -> list[DiscoveredSourceCandidate]:
        semaphore = asyncio.Semaphore(4)

        async def probe(url: str, rank: int) -> list[_ProbeResult]:
            async with semaphore:
                try:
                    final_url, body, ctype = await asyncio.wait_for(
                        self._fetch(url), timeout=PROBE_TIMEOUT_SEC + 2
                    )
                except (AppError, TimeoutError) as exc:
                    logger.debug("discovery_probe_failed", url=url, error=str(exc))
                    return []
            # One level of sitemap-index expansion (e.g. robots.txt -> sitemap index).
            if is_sitemap_payload(body):
                try:
                    parsed = parse_sitemap(body)
                except AppError:
                    return []
                if parsed.kind == "index":
                    children = sorted(
                        (u for u in parsed.child_sitemaps if _is_article_sitemap(u)),
                        key=lambda u: (0 if "news" in _url_path(u) else 1),
                    )[:2]
                    nested = await asyncio.gather(*(probe(c, rank + 1) for c in children))
                    return [r for group in nested for r in group]
            cand = await self._candidate_from_payload(final_url, body, ctype, site_name=site_name)
            return [_ProbeResult(cand, rank)] if cand else []

        tasks = [asyncio.create_task(probe(u, r)) for u, r in probes]
        done, pending = await asyncio.wait(tasks, timeout=max(3.0, self._remaining()))
        for task in pending:
            task.cancel()
        if pending:
            self._budget_exhausted = True
            logger.info("discovery_budget_exhausted", unfinished_probes=len(pending))
        results = [
            r
            for task in done
            if not task.cancelled() and task.exception() is None
            for r in task.result()
        ]

        by_url: dict[str, _ProbeResult] = {}
        for res in results:
            existing = by_url.get(res.candidate.url)
            if existing is None or res.rank < existing.rank:
                by_url[res.candidate.url] = res

        def sort_key(res: _ProbeResult) -> tuple[int, int, int, int]:
            # Fresh sources first, then feeds (richer data) before sitemaps.
            stale = _is_stale(res.candidate.latest_published_at)
            is_sitemap = res.candidate.collection_method == CollectionMethod.SITEMAP
            return (int(stale), int(is_sitemap), res.rank, -res.candidate.item_count)

        ordered = sorted(by_url.values(), key=sort_key)
        return [r.candidate for r in ordered[:MAX_CANDIDATES]]

    # ------------------------------------------------------------- candidates

    async def _candidate_from_payload(
        self,
        url: str,
        body: bytes,
        content_type: str | None,
        *,
        site_name: str | None,
    ) -> DiscoveredSourceCandidate | None:
        stripped = body.lstrip()
        try:
            if is_sitemap_payload(body):
                return await self._sitemap_candidate(url, body, site_name=site_name)
            if looks_like_html(body, content_type):
                return None
            if stripped.startswith(b"<"):
                return self._feed_candidate(url, body, site_name=site_name)
            if stripped.startswith((b"{", b"[")):
                return self._json_candidate(url, body, site_name=site_name)
        except AppError as exc:
            logger.debug("discovery_parse_failed", url=url, error=str(exc))
        return None

    def _feed_candidate(
        self, url: str, body: bytes, *, site_name: str | None
    ) -> DiscoveredSourceCandidate | None:
        feed = RSSFeedAdapter().parse_feed(body, source_url=url)
        if not feed.items:
            return None
        items = sorted(
            feed.items,
            key=lambda it: it.published_at or datetime.min.replace(tzinfo=UTC),
            reverse=True,
        )
        timestamps = [it.published_at for it in items]
        warnings: list[str] = []
        if _is_stale(_latest(timestamps)):
            warnings.append("This feed has no items from the last 24 hours; it may be outdated.")
        max_items = get_settings().ingestion_max_items_per_poll
        if len(items) > max_items:
            warnings.append(
                f"Feed lists {len(items)} items; only the newest {max_items} are "
                "processed per poll."
            )
        name = _pick_name(url, feed.title, site_name)
        return DiscoveredSourceCandidate(
            url=url,
            kind=feed.feed_format.upper(),
            title=feed.title,
            suggested_name=name,
            platform=SourcePlatform.RSS,
            source_type=SourceType.NEWS_WEBSITE,
            collection_method=CollectionMethod.RSS,
            polling_interval_sec=_suggest_interval(timestamps),
            item_count=len(items),
            latest_published_at=_latest(timestamps),
            auto_collect=True,
            preview=[
                DiscoveredPreviewItem(
                    title=it.title,
                    url=it.canonical_url,
                    published_at=it.published_at,
                    image_url=it.image_url,
                )
                for it in items[:PREVIEW_ITEMS]
            ],
            warnings=warnings,
        )

    def _json_candidate(
        self, url: str, body: bytes, *, site_name: str | None
    ) -> DiscoveredSourceCandidate | None:
        items = WebsiteAPIFeedAdapter().parse(body, source_url=url)
        if not items:
            return None
        timestamps = [it.published_at for it in items]
        return DiscoveredSourceCandidate(
            url=url,
            kind="JSON_API",
            title=None,
            suggested_name=_pick_name(url, site_name),
            platform=SourcePlatform.WEB,
            source_type=SourceType.NEWS_WEBSITE,
            collection_method=CollectionMethod.OFFICIAL_API,
            polling_interval_sec=_suggest_interval(timestamps),
            item_count=len(items),
            latest_published_at=_latest(timestamps),
            auto_collect=True,
            preview=[
                DiscoveredPreviewItem(
                    title=it.title, url=it.canonical_url, published_at=it.published_at
                )
                for it in items[:PREVIEW_ITEMS]
            ],
        )

    async def _sitemap_candidate(
        self, url: str, body: bytes, *, site_name: str | None
    ) -> DiscoveredSourceCandidate | None:
        parsed = parse_sitemap(body)
        if parsed.kind != "urlset" or not parsed.entries:
            return None
        entries = sorted(
            parsed.entries,
            key=lambda e: e.best_timestamp or datetime.min.replace(tzinfo=UTC),
            reverse=True,
        )
        timestamps = [e.best_timestamp for e in entries]
        latest = _latest(timestamps)
        warnings: list[str] = []
        if _is_stale(latest):
            warnings.append("This sitemap has no entries from the last 24 hours; it may be outdated.")

        preview_entries = entries[:PREVIEW_ITEMS]

        async def preview_title(idx: int) -> tuple[str, str | None]:
            entry = preview_entries[idx]
            if entry.news_title or idx >= SITEMAP_PREVIEW_ENRICH:
                return entry.news_title or entry.url, entry.image_url
            try:
                final_url, page, ctype = await asyncio.wait_for(
                    self._fetch(entry.url), timeout=PROBE_TIMEOUT_SEC
                )
            except (AppError, TimeoutError):
                return entry.url, entry.image_url
            meta = parse_page_metadata(page, base_url=final_url, content_type=ctype)
            return meta.title or entry.url, entry.image_url or meta.image_url

        titles = await asyncio.gather(*(preview_title(i) for i in range(len(preview_entries))))
        tokens = _path_tokens(url)
        label = next(
            (
                t
                for t in sorted(tokens)
                if "sitemap" not in t and t not in {"cate", "category", "xml", "news"}
            ),
            None,
        )
        base_name = _pick_name(url, site_name)
        name = f"{base_name} – {label}" if label else base_name
        return DiscoveredSourceCandidate(
            url=url,
            kind="SITEMAP",
            title=None,
            suggested_name=name[:160],
            platform=SourcePlatform.WEB,
            source_type=SourceType.NEWS_WEBSITE,
            collection_method=CollectionMethod.SITEMAP,
            polling_interval_sec=max(600, _suggest_interval(timestamps)),
            item_count=len(entries),
            latest_published_at=latest,
            auto_collect=True,
            preview=[
                DiscoveredPreviewItem(
                    title=title, url=entry.url, published_at=entry.best_timestamp, image_url=img
                )
                for entry, (title, img) in zip(preview_entries, titles, strict=True)
            ],
            warnings=warnings,
        )
