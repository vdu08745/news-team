import asyncio
import hashlib
import html
import ipaddress
import re
import socket
from collections.abc import Callable, Sequence
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

import httpx

from app.core.exceptions import AppError, ValidationAppError

TRACKING_QUERY_PARAMS = frozenset(
    {
        "fbclid",
        "gclid",
        "mc_cid",
        "mc_eid",
        "ref",
        "source",
        "igshid",
        "_hsenc",
        "_hsmi",
        "spm",
    }
)
TRACKING_QUERY_PREFIXES = ("utm_", "fb_", "yclid")
BLOCKED_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
        "metadata",
    }
)
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WHITESPACE_RE = re.compile(r"\s+")


class SSRFError(ValidationAppError):
    def __init__(self, message: str, *, details: dict | None = None) -> None:
        super().__init__(message=message, code="SSRF_BLOCKED", details=details)


class SourceFetchError(AppError):
    """Base error raised when polling an external source fails."""


class SourceAuthError(SourceFetchError):
    def __init__(self, message: str = "Source requires authentication") -> None:
        super().__init__(code="SOURCE_AUTH_REQUIRED", message=message, status_code=502)


class SourceRateLimitError(SourceFetchError):
    def __init__(self, message: str = "Source rate limited requests") -> None:
        super().__init__(code="SOURCE_RATE_LIMITED", message=message, status_code=429)


class SourceTransientError(SourceFetchError):
    def __init__(self, message: str = "Source temporarily unavailable") -> None:
        super().__init__(code="SOURCE_TRANSIENT_ERROR", message=message, status_code=502)


class SourceUnsupportedError(SourceFetchError):
    def __init__(self, message: str = "Source collection method unsupported") -> None:
        super().__init__(code="SOURCE_UNSUPPORTED", message=message, status_code=422)


ResolverFn = Callable[[str, int], Sequence[str]]


def default_dns_resolver(hostname: str, port: int) -> list[str]:
    """Resolve hostname to unique IP strings using system DNS."""
    infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    ips: list[str] = []
    for info in infos:
        sockaddr = info[4]
        if sockaddr and isinstance(sockaddr[0], str):
            ip_str = sockaddr[0].split("%", 1)[0]
            if ip_str not in ips:
                ips.append(ip_str)
    return ips


def is_public_ip(ip_str: str) -> bool:
    """Return True only if IP is globally routable (not private, loopback, link-local, etc.)."""
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    ):
        return False
    return ip_obj.is_global


def validate_url_syntax(raw_url: str) -> tuple[str, str, int]:
    """Validate URL scheme, credentials, hostname, and direct IP literals without DNS."""
    cleaned = raw_url.strip()
    parsed = urlparse(cleaned)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        raise SSRFError(f"Unsupported URL scheme '{parsed.scheme}'")
    if parsed.username or parsed.password:
        raise SSRFError("URLs containing embedded credentials are not allowed")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise SSRFError("URL must include a valid hostname")
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(
        (".local", ".internal", ".localhost")
    ):
        raise SSRFError(f"Blocked internal hostname '{hostname}'")

    port = parsed.port or (443 if scheme == "https" else 80)
    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        pass
    else:
        if not is_public_ip(hostname):
            raise SSRFError(f"Direct IP '{hostname}' is not publicly routable")

    return cleaned, hostname, port


def validate_outbound_url(
    raw_url: str,
    *,
    resolver: ResolverFn = default_dns_resolver,
) -> str:
    """Validate URL scheme, hostname, and resolved IPs against SSRF attacks."""
    cleaned, hostname, port = validate_url_syntax(raw_url)

    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        try:
            resolved_ips = list(resolver(hostname, port))
        except OSError as exc:
            raise SSRFError(f"Unable to resolve hostname '{hostname}'") from exc
        if not resolved_ips:
            raise SSRFError(f"No IP addresses resolved for '{hostname}'")
        for ip_str in resolved_ips:
            if not is_public_ip(ip_str):
                raise SSRFError(
                    f"Resolved IP '{ip_str}' for '{hostname}' is not publicly routable"
                )

    return cleaned


def canonicalize_url(raw_url: str) -> str:
    """Normalize URL by removing fragments, tracking query params, and default ports."""
    parsed = urlparse(raw_url.strip())
    scheme = parsed.scheme.lower() or "https"
    hostname = (parsed.hostname or "").lower()
    port = parsed.port
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        port = None

    netloc = hostname
    if ":" in hostname and not hostname.startswith("["):
        netloc = f"[{hostname}]"
    if port is not None:
        netloc = f"{netloc}:{port}"

    path = parsed.path or "/"
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")

    filtered_params: list[tuple[str, str]] = []
    for k, v in parse_qsl(parsed.query, keep_blank_values=False):
        lower_k = k.lower()
        if lower_k in TRACKING_QUERY_PARAMS or any(
            lower_k.startswith(prefix) for prefix in TRACKING_QUERY_PREFIXES
        ):
            continue
        filtered_params.append((k, v))
    filtered_params.sort()
    query = urlencode(filtered_params, doseq=True)

    return urlunparse((scheme, netloc, path, "", query, ""))


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def normalize_text(value: str | None) -> str:
    if not value:
        return ""
    # Some publishers double-escape entities (e.g. "&amp;apos;"), so unescape up to twice.
    unescaped = html.unescape(value)
    if "&" in unescaped:
        unescaped = html.unescape(unescaped)
    stripped = _HTML_TAG_RE.sub(" ", unescaped)
    return _WHITESPACE_RE.sub(" ", stripped).strip()


def truncate_excerpt(value: str | None, max_chars: int = 500) -> str | None:
    cleaned = normalize_text(value)
    if not cleaned:
        return None
    if len(cleaned) <= max_chars:
        return cleaned
    clipped = cleaned[: max_chars - 3].rstrip()
    return f"{clipped}..."


def compute_content_hash(title: str, excerpt: str | None) -> str:
    norm_title = normalize_text(title).lower()
    norm_excerpt = normalize_text(excerpt).lower()
    return sha256_hex(f"{norm_title}\n{norm_excerpt}")


async def safe_fetch_bytes(
    url: str,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = 15.0,
    max_bytes: int = 5 * 1024 * 1024,
    max_redirects: int = 3,
    resolver: ResolverFn = default_dns_resolver,
    client: httpx.AsyncClient | None = None,
) -> tuple[str, bytes, str | None]:
    """Fetch URL with per-hop SSRF validation, manual redirect handling, and size cap."""
    # DNS resolution is blocking; run it in a thread so a slow resolver cannot stall
    # the event loop (and with it every other request served by this process).
    current_url = await asyncio.to_thread(validate_outbound_url, url, resolver=resolver)
    owns_client = client is None
    active_client = client or httpx.AsyncClient(
        timeout=httpx.Timeout(timeout),
        follow_redirects=False,
    )

    try:
        for _ in range(max_redirects + 1):
            response = await active_client.get(current_url, headers=headers)
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                if not location:
                    raise SourceTransientError("Redirect response missing Location header")
                next_url = urljoin(current_url, location)
                current_url = await asyncio.to_thread(
                    validate_outbound_url, next_url, resolver=resolver
                )
                continue

            if response.status_code in {401, 403}:
                raise SourceAuthError(
                    f"Source returned HTTP {response.status_code} (auth required)"
                )
            if response.status_code == 429:
                raise SourceRateLimitError("Source returned HTTP 429 Too Many Requests")
            if response.status_code >= 500:
                raise SourceTransientError(
                    f"Source returned HTTP {response.status_code}"
                )
            if response.status_code >= 400:
                raise SourceFetchError(
                    code="SOURCE_HTTP_ERROR",
                    message=f"Source returned HTTP {response.status_code}",
                    status_code=502,
                )

            content_length = response.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > max_bytes:
                raise SourceFetchError(
                    code="SOURCE_PAYLOAD_TOO_LARGE",
                    message="Source response exceeded maximum allowed size",
                    status_code=502,
                )

            body = response.content
            if len(body) > max_bytes:
                raise SourceFetchError(
                    code="SOURCE_PAYLOAD_TOO_LARGE",
                    message="Source response exceeded maximum allowed size",
                    status_code=502,
                )

            return current_url, body, response.headers.get("content-type")

        raise SourceTransientError("Exceeded maximum redirect hops")
    except httpx.TimeoutException as exc:
        raise SourceTransientError("Timed out waiting for source response") from exc
    except httpx.RequestError as exc:
        raise SourceTransientError(f"Network error fetching source: {exc}") from exc
    finally:
        if owns_client:
            await active_client.aclose()
