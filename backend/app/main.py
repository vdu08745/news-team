from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import redis.asyncio as aioredis
from sqlalchemy import text

from app.api.router import api_router
from app.core.config import get_settings
from app.core.database import dispose_engine, get_engine
from app.core.exceptions import AppError
from app.core.logging import (
    configure_logging,
    get_logger,
    request_id_ctx,
    user_id_ctx,
)
from app.core.rate_limit import rate_limiter
from app.core.storage import get_object_storage
from app.schemas.common import HealthStatus

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info("app_starting", environment=settings.environment)
    yield
    await rate_limiter.close()
    await dispose_engine()
    logger.info("app_stopped")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-Id") or f"req_{uuid4().hex[:16]}"
        req_token = request_id_ctx.set(req_id)
        uid_token = user_id_ctx.set(None)
        try:
            response = await call_next(request)
            response.headers["X-Request-Id"] = req_id
            return response
        finally:
            request_id_ctx.reset(req_token)
            user_id_ctx.reset(uid_token)

    @app.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                    "request_id": request_id_ctx.get(),
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Request validation failed",
                    "details": {"errors": exc.errors()},
                    "request_id": request_id_ctx.get(),
                }
            },
        )

    @app.get("/health/live", response_model=HealthStatus, tags=["Health"])
    async def health_live() -> HealthStatus:
        return HealthStatus(status="ok", checks={"process": "ok"})

    @app.get("/health/ready", response_model=HealthStatus, tags=["Health"])
    async def health_ready() -> JSONResponse:
        checks: dict[str, str] = {}
        overall_ok = True

        # Database check
        try:
            engine = get_engine()
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            checks["postgres"] = "ok"
        except Exception as exc:
            logger.warning("health_postgres_failed", error=str(exc))
            checks["postgres"] = "error"
            overall_ok = False

        # Redis check
        try:
            redis_client = aioredis.from_url(
                settings.redis_url, socket_connect_timeout=1.5, socket_timeout=1.5
            )
            await redis_client.ping()
            await redis_client.aclose()
            checks["redis"] = "ok"
        except Exception as exc:
            logger.warning("health_redis_failed", error=str(exc))
            checks["redis"] = "error"
            overall_ok = False

        # Object storage check
        try:
            if get_object_storage().health_check():
                checks["storage"] = "ok"
            else:
                checks["storage"] = "error"
                overall_ok = False
        except Exception as exc:
            logger.warning("health_storage_failed", error=str(exc))
            checks["storage"] = "error"
            overall_ok = False

        status_code = (
            status.HTTP_200_OK
            if overall_ok
            else status.HTTP_503_SERVICE_UNAVAILABLE
        )
        return JSONResponse(
            status_code=status_code,
            content=HealthStatus(
                status="ok" if overall_ok else "degraded",
                checks=checks,
            ).model_dump(),
        )

    app.include_router(api_router, prefix=settings.api_prefix)
    return app


app = create_app()
