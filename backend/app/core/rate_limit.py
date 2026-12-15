from collections import defaultdict, deque
from collections.abc import Callable
import time
from uuid import uuid4

from fastapi import Request
import redis.asyncio as aioredis

from app.core.config import get_settings
from app.core.exceptions import RateLimitExceededError
from app.core.logging import get_logger

logger = get_logger(__name__)


class RateLimiter:
    """Sliding-window rate limiter backed by Redis with in-memory test fallback."""

    def __init__(self) -> None:
        self._redis: aioredis.Redis | None = None
        self._memory_windows: dict[str, deque[float]] = defaultdict(deque)

    async def _get_redis(self) -> aioredis.Redis | None:
        settings = get_settings()
        if not settings.redis_url:
            return None
        if self._redis is None:
            self._redis = aioredis.from_url(
                settings.redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=1.0,
                socket_timeout=1.0,
            )
        return self._redis

    async def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return

        now = time.time()
        window_start = now - window_seconds
        redis_client = await self._get_redis()
        if redis_client is not None:
            try:
                redis_key = f"ratelimit:{key}"
                member = f"{now}:{uuid4().hex}"
                pipe = redis_client.pipeline()
                pipe.zremrangebyscore(redis_key, 0, window_start)
                pipe.zcard(redis_key)
                pipe.zadd(redis_key, {member: now})
                pipe.expire(redis_key, window_seconds)
                results = await pipe.execute()
                current_count = int(results[1])
                if current_count >= limit:
                    raise RateLimitExceededError(
                        message="Too many requests; please retry shortly.",
                        details={"limit": limit, "window_seconds": window_seconds},
                    )
                return
            except RateLimitExceededError:
                raise
            except Exception as exc:
                logger.warning("rate_limit_redis_fallback", error=str(exc))

        # In-memory fallback for environments without Redis (e.g. unit tests)
        bucket = self._memory_windows[key]
        while bucket and bucket[0] <= window_start:
            bucket.popleft()
        if len(bucket) >= limit:
            raise RateLimitExceededError(
                message="Too many requests; please retry shortly.",
                details={"limit": limit, "window_seconds": window_seconds},
            )
        bucket.append(now)

    def reset_memory(self) -> None:
        """Reset in-memory sliding windows (used in tests)."""
        self._memory_windows.clear()

    async def close(self) -> None:
        if self._redis is not None:
            await self._redis.aclose()
            self._redis = None


rate_limiter = RateLimiter()


def rate_limit(scope: str, limit: int | None = None, window_seconds: int = 60) -> Callable:
    """FastAPI dependency enforcing a sliding-window rate limit per client IP."""

    async def dependency(request: Request) -> None:
        settings = get_settings()
        effective_limit = limit or (
            settings.rate_limit_auth_per_minute
            if scope.startswith("auth")
            else settings.rate_limit_api_per_minute
        )
        client_ip = request.client.host if request.client else "unknown"
        await rate_limiter.check(
            key=f"{scope}:{client_ip}",
            limit=effective_limit,
            window_seconds=window_seconds,
        )

    return dependency
