from celery import Celery

from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger

settings = get_settings()
configure_logging(settings.log_level)
logger = get_logger(__name__)

celery_app = Celery(
    "newsroom",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.workers.tasks.phase2"],
)

celery_app.conf.update(
    task_default_queue="default",
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "app.workers.tasks.phase2.dispatch_due_source_polls": {"queue": "ingest"},
        "app.workers.tasks.phase2.poll_single_source": {"queue": "ingest"},
        "app.workers.tasks.phase2.cluster_unassigned_items": {"queue": "ai"},
        "app.workers.tasks.phase2.recompute_trend_scores": {"queue": "ai"},
    },
    beat_schedule={
        "system-heartbeat-every-5m": {
            "task": "app.workers.celery_app.system_heartbeat",
            "schedule": 300.0,
        },
        "dispatch-due-source-polls-every-60s": {
            "task": "app.workers.tasks.phase2.dispatch_due_source_polls",
            "schedule": 60.0,
        },
        "cluster-unassigned-items-every-5m": {
            "task": "app.workers.tasks.phase2.cluster_unassigned_items",
            "schedule": 300.0,
        },
        "recompute-trend-scores-every-15m": {
            "task": "app.workers.tasks.phase2.recompute_trend_scores",
            "schedule": 900.0,
        },
    },
)


@celery_app.task(name="app.workers.celery_app.system_heartbeat")
def system_heartbeat() -> dict[str, str]:
    """Lightweight periodic heartbeat verifying worker & beat execution."""
    logger.info("celery_system_heartbeat")
    return {"status": "ok"}
