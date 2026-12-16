import asyncio
from collections.abc import Awaitable, Callable
from contextlib import contextmanager
from typing import Any, TypeVar
from uuid import UUID

import redis
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.logging import get_logger
from app.modules.news.service import NewsIngestionService
from app.modules.sources.repository import SourceRepository
from app.modules.trends.service import TrendService
from app.workers.celery_app import celery_app

logger = get_logger(__name__)
T = TypeVar("T")


def _run_with_db[T](coro_factory: Callable[[AsyncSession], Awaitable[T]]) -> T:
    """Execute an async DB coroutine safely inside a Celery worker process."""

    async def runner() -> T:
        settings = get_settings()
        engine = create_async_engine(
            settings.database_url,
            echo=settings.db_echo,
            poolclass=NullPool,
        )
        session_factory = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
        try:
            async with session_factory() as session:
                try:
                    return await coro_factory(session)
                except Exception:
                    await session.rollback()
                    raise
        finally:
            await engine.dispose()

    return asyncio.run(runner())


@contextmanager
def _redis_task_lock(name: str, entity_id: str, timeout_sec: int = 180):
    """Acquire a best-effort Redis distributed lock to avoid duplicate task execution."""
    settings = get_settings()
    if not settings.redis_url:
        yield True
        return

    client = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=2.0)
    lock_key = f"lock:task:{name}:{entity_id}"
    acquired = False
    try:
        acquired = bool(client.set(lock_key, "1", nx=True, ex=timeout_sec))
        yield acquired
    except redis.RedisError as exc:
        logger.warning("celery_lock_redis_error", key=lock_key, error=str(exc))
        yield True
    finally:
        if acquired:
            try:
                client.delete(lock_key)
            except redis.RedisError as exc:
                logger.warning("celery_lock_release_failed", key=lock_key, error=str(exc))
        try:
            client.close()
        except redis.RedisError as exc:
            logger.warning("celery_lock_close_failed", key=lock_key, error=str(exc))


@celery_app.task(
    name="app.workers.tasks.phase2.dispatch_due_source_polls",
    queue="ingest",
)
def dispatch_due_source_polls_task() -> dict[str, int]:
    """Find enabled sources whose next_poll_at is due and enqueue poll tasks."""

    async def _find_due(session: AsyncSession) -> list[str]:
        repo = SourceRepository(session)
        ids = await repo.list_due_source_ids(limit=50)
        return [str(sid) for sid in ids]

    due_ids = _run_with_db(_find_due)
    for sid in due_ids:
        poll_single_source_task.delay(sid)
    logger.info("dispatched_due_source_polls", count=len(due_ids))
    return {"dispatched": len(due_ids)}


@celery_app.task(
    name="app.workers.tasks.phase2.poll_single_source",
    bind=True,
    queue="ingest",
    soft_time_limit=60,
    time_limit=90,
)
def poll_single_source_task(self: Any, source_id: str) -> dict[str, Any]:
    """Poll a single news/social source with distributed lock protection."""
    with _redis_task_lock("poll_single_source", source_id, timeout_sec=120) as acquired:
        if not acquired:
            logger.info("poll_single_source_skipped_locked", source_id=source_id)
            return {"status": "skipped_locked", "source_id": source_id}

        async def _poll(session: AsyncSession) -> dict[str, Any]:
            service = NewsIngestionService(session)
            run = await service.poll_source(
                UUID(source_id),
                celery_task_id=str(getattr(self.request, "id", "") or ""),
            )
            return {
                "run_id": str(run.id),
                "source_id": source_id,
                "status": run.status,
                "items_fetched": run.items_fetched,
                "items_created": run.items_created,
                "items_deduplicated": run.items_deduplicated,
                "error_message": run.error_message,
            }

        return _run_with_db(_poll)


@celery_app.task(
    name="app.workers.tasks.phase2.cluster_unassigned_items",
    queue="ai",
    soft_time_limit=120,
    time_limit=180,
)
def cluster_unassigned_items_task() -> dict[str, int]:
    """Embed new items and cluster them into semantic events."""
    with _redis_task_lock("cluster_unassigned_items", "global", timeout_sec=240) as acquired:
        if not acquired:
            return {"skipped_locked": 1}

        async def _cluster(session: AsyncSession) -> dict[str, int]:
            service = TrendService(session)
            res = await service.cluster_unassigned_items()
            return res.model_dump()

        result = _run_with_db(_cluster)
        logger.info("clustered_unassigned_items", **result)
        return result


@celery_app.task(
    name="app.workers.tasks.phase2.recompute_trend_scores",
    queue="ai",
    soft_time_limit=120,
    time_limit=180,
)
def recompute_trend_scores_task() -> dict[str, int]:
    """Recompute composite trend scores and append trend_history snapshots."""
    with _redis_task_lock("recompute_trend_scores", "global", timeout_sec=240) as acquired:
        if not acquired:
            return {"skipped_locked": 1}

        async def _recompute(session: AsyncSession) -> int:
            service = TrendService(session)
            return await service.recompute_trend_scores()

        updated = _run_with_db(_recompute)
        logger.info("recomputed_trend_scores", events_updated=updated)
        return {"events_updated": updated}
