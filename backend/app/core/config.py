from functools import lru_cache
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "AI Newsroom"
    environment: str = "development"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"

    # Security & JWT
    jwt_secret_key: str = Field(
        default="dev-only-change-this-jwt-secret-key-at-least-32-bytes"
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    encryption_key: str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
    allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )

    # Bootstrap admin (configured via .env)
    bootstrap_admin_email: str = ""
    bootstrap_admin_password: str = ""
    bootstrap_admin_name: str = "Newsroom Admin"

    # Database
    database_url: str = (
        "postgresql+asyncpg://newsroom:newsroom_dev_password@localhost:5432/newsroom"
    )
    database_url_sync: str = (
        "postgresql+psycopg://newsroom:newsroom_dev_password@localhost:5432/newsroom"
    )
    db_echo: bool = False

    # Redis & Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Object Storage (S3 / R2 / MinIO)
    s3_endpoint_url: str = "http://localhost:9000"
    s3_public_endpoint_url: str = "http://localhost:9000"
    s3_access_key_id: str = "minioadmin"
    s3_secret_access_key: str = "minioadmin"
    s3_bucket_name: str = "newsroom-assets"
    s3_region: str = "us-east-1"
    s3_use_ssl: bool = False

    # Rate limits
    rate_limit_enabled: bool = True
    rate_limit_auth_per_minute: int = 30
    rate_limit_api_per_minute: int = 240

    # Ingestion & SSRF safety
    ingestion_http_timeout_sec: float = 15.0
    ingestion_max_response_bytes: int = 5 * 1024 * 1024
    ingestion_user_agent: str = "AINewsroomBot/1.0 (+https://newsroom.dev)"
    # Newest N items kept per poll (some feeds list 1000+ entries).
    ingestion_max_items_per_poll: int = 100
    # Sitemap sources: max article pages fetched per poll to read og:title/description.
    ingestion_sitemap_enrich_per_poll: int = 20
    ingestion_sitemap_lookback_hours: int = 48
    ingestion_sitemap_enrich_concurrency: int = 4

    # AI / Embeddings / Clustering
    embedding_provider: str = "local"  # local | openai
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536
    llm_provider: str = "mock"  # mock | openai | openai_compatible
    llm_model: str = "gpt-4o-mini"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    clustering_similarity_threshold: float = 0.82
    clustering_lookback_hours: int = 72

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_allowed_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
