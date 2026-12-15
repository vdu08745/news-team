from typing import Protocol

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class ObjectStorage(Protocol):
    """Abstract port for S3-compatible / Cloudflare R2 object storage."""

    def ensure_bucket(self) -> None: ...

    def put_object(self, key: str, data: bytes, content_type: str) -> str: ...

    def get_presigned_download_url(self, key: str, ttl_seconds: int = 3600) -> str: ...

    def get_presigned_upload_url(
        self, key: str, content_type: str, ttl_seconds: int = 900
    ) -> str: ...

    def delete_object(self, key: str) -> None: ...

    def health_check(self) -> bool: ...


class S3StorageAdapter:
    """Boto3 S3-compatible object storage adapter (MinIO, AWS S3, Cloudflare R2)."""

    def __init__(self) -> None:
        settings = get_settings()
        self.bucket = settings.s3_bucket_name
        common_kwargs = {
            "aws_access_key_id": settings.s3_access_key_id,
            "aws_secret_access_key": settings.s3_secret_access_key,
            "region_name": settings.s3_region,
            "use_ssl": settings.s3_use_ssl,
            "config": BotoConfig(signature_version="s3v4"),
        }
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            **common_kwargs,
        )
        self._public_client = boto3.client(
            "s3",
            endpoint_url=settings.s3_public_endpoint_url or settings.s3_endpoint_url,
            **common_kwargs,
        )

    def ensure_bucket(self) -> None:
        try:
            self._client.head_bucket(Bucket=self.bucket)
        except ClientError:
            logger.info("creating_s3_bucket", bucket=self.bucket)
            self._client.create_bucket(Bucket=self.bucket)

    def put_object(self, key: str, data: bytes, content_type: str) -> str:
        self._client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return key

    def get_presigned_download_url(self, key: str, ttl_seconds: int = 3600) -> str:
        return self._public_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=ttl_seconds,
        )

    def get_presigned_upload_url(
        self, key: str, content_type: str, ttl_seconds: int = 900
    ) -> str:
        return self._public_client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=ttl_seconds,
        )

    def delete_object(self, key: str) -> None:
        self._client.delete_object(Bucket=self.bucket, Key=key)

    def health_check(self) -> bool:
        try:
            self._client.list_buckets()
            return True
        except Exception as exc:
            logger.warning("s3_health_check_failed", error=str(exc))
            return False


def get_object_storage() -> ObjectStorage:
    """Return configured ObjectStorage implementation."""
    return S3StorageAdapter()
