from contextvars import ContextVar
import logging
import sys

import structlog

request_id_ctx: ContextVar[str | None] = ContextVar("request_id", default=None)
user_id_ctx: ContextVar[str | None] = ContextVar("user_id", default=None)


def add_context_vars(
    _logger: object, _method_name: str, event_dict: dict[str, object]
) -> dict[str, object]:
    """Inject correlation and actor IDs into structured log records."""
    req_id = request_id_ctx.get()
    if req_id is not None:
        event_dict.setdefault("request_id", req_id)
    uid = user_id_ctx.get()
    if uid is not None:
        event_dict.setdefault("user_id", uid)
    return event_dict


def configure_logging(log_level: str = "INFO") -> None:
    """Configure stdlib and structlog JSON logging."""
    level = getattr(logging, log_level.upper(), logging.INFO)
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=level,
        force=True,
    )
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            add_context_vars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(level),
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    """Return a bound structlog logger."""
    return structlog.get_logger(name)
