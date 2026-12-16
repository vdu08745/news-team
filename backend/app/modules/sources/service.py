import json
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.core.rbac import PermissionCode
from app.core.rbac_check import assert_project_permission
from app.core.security import decrypt_secret, encrypt_secret
from app.integrations.feeds.ssrf import validate_url_syntax
from app.models.identity import User
from app.models.intelligence import AccessStatus, CollectionRun, NewsSource
from app.models.mixins import utcnow
from app.modules.projects.repository import ProjectRepository
from app.modules.sources.repository import SourceRepository
from app.modules.sources.schemas import (
    NewsSourceCreate,
    NewsSourceUpdate,
    normalize_legacy_source_type,
)
from app.modules.users.service import record_audit_log


def validate_source_url_syntax(raw_url: str) -> str:
    """Validate URL syntax and reject obvious SSRF hostnames/IPs without requiring live DNS."""
    cleaned, _hostname, _port = validate_url_syntax(raw_url)
    return cleaned


class SourceService:
    """Business logic for configuring and monitoring news & social sources."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = SourceRepository(session)
        self.project_repo = ProjectRepository(session)

    async def create_source(
        self,
        payload: NewsSourceCreate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> NewsSource:
        if payload.project_id is not None:
            project = await self.project_repo.get_project_by_id(payload.project_id)
            if project is None:
                raise NotFoundError(
                    message="Project not found", code="PROJECT_NOT_FOUND"
                )
            await assert_project_permission(
                self.session,
                user=actor,
                project_id=payload.project_id,
                permission=PermissionCode.SOURCES_WRITE,
            )

        clean_url = validate_source_url_syntax(str(payload.url))
        encrypted_auth = (
            encrypt_secret(json.dumps(payload.auth_config))
            if payload.auth_config
            else None
        )

        initial_status = AccessStatus.ACTIVE.value
        if (
            payload.platform.value in {"TIKTOK", "FACEBOOK", "X"}
            and payload.collection_method.value in {"OFFICIAL_API", "AUTHORIZED_INTEGRATION"}
            and not payload.auth_config
        ):
            initial_status = AccessStatus.AUTH_REQUIRED.value

        source = NewsSource(
            project_id=payload.project_id,
            name=payload.name,
            url=clean_url,
            platform=payload.platform.value,
            source_type=payload.source_type.value,
            collection_method=payload.collection_method.value,
            enabled=payload.enabled,
            polling_interval_sec=payload.polling_interval_sec,
            access_status=initial_status,
            reliability_score=payload.reliability_score,
            auth_config_encrypted=encrypted_auth,
            next_poll_at=utcnow() if payload.enabled else None,
        )
        self.session.add(source)
        await self.session.flush()

        await record_audit_log(
            self.session,
            action="source.create",
            resource_type="news_source",
            actor_id=actor.id,
            project_id=payload.project_id,
            resource_id=source.id,
            ip_address=ip_address,
            details={
                "name": source.name,
                "platform": source.platform,
                "collection_method": source.collection_method,
            },
        )
        await self.session.commit()
        await self.session.refresh(source)
        return source

    async def get_source(self, source_id: UUID) -> NewsSource:
        source = await self.repo.get_by_id(source_id)
        if source is None:
            raise NotFoundError(
                message="News source not found", code="SOURCE_NOT_FOUND"
            )
        return source

    async def list_sources(
        self,
        *,
        project_id: UUID | None = None,
        include_global: bool = True,
        source_type: str | None = None,
        platform: str | None = None,
        enabled: bool | None = None,
        access_status: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[NewsSource], int]:
        return await self.repo.list_sources(
            project_id=project_id,
            include_global=include_global,
            source_type=normalize_legacy_source_type(source_type),
            platform=platform,
            enabled=enabled,
            access_status=access_status,
            search=search,
            page=page,
            page_size=page_size,
        )

    async def update_source(
        self,
        source_id: UUID,
        payload: NewsSourceUpdate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> NewsSource:
        source = await self.get_source(source_id)
        if source.project_id is not None:
            await assert_project_permission(
                self.session,
                user=actor,
                project_id=source.project_id,
                permission=PermissionCode.SOURCES_WRITE,
            )

        changes: dict[str, Any] = {}
        if payload.name is not None:
            source.name = payload.name.strip()
            changes["name"] = source.name
        if payload.url is not None:
            source.url = validate_source_url_syntax(str(payload.url))
            changes["url"] = source.url
        if payload.platform is not None:
            source.platform = payload.platform.value
            changes["platform"] = source.platform
        if payload.source_type is not None:
            source.source_type = payload.source_type.value
            changes["source_type"] = source.source_type
        if payload.collection_method is not None:
            source.collection_method = payload.collection_method.value
            changes["collection_method"] = source.collection_method
        if payload.enabled is not None:
            source.enabled = payload.enabled
            if payload.enabled and source.next_poll_at is None:
                source.next_poll_at = utcnow()
            changes["enabled"] = source.enabled
        if payload.polling_interval_sec is not None:
            source.polling_interval_sec = payload.polling_interval_sec
            changes["polling_interval_sec"] = source.polling_interval_sec
        if payload.access_status is not None:
            source.access_status = payload.access_status.value
            changes["access_status"] = source.access_status
        if payload.reliability_score is not None:
            source.reliability_score = payload.reliability_score
            changes["reliability_score"] = str(source.reliability_score)
        if payload.auth_config is not None:
            source.auth_config_encrypted = encrypt_secret(json.dumps(payload.auth_config))
            changes["auth_config_updated"] = True

        # Fixing a source's URL/method (or re-activating it) gives it a clean slate
        # and schedules it right away instead of waiting out the failure backoff.
        if source.enabled and (
            "url" in changes
            or "collection_method" in changes
            or changes.get("access_status") == AccessStatus.ACTIVE.value
        ):
            source.consecutive_failures = 0
            source.last_error = None
            if source.collection_method != "MANUAL_IMPORT":
                source.next_poll_at = utcnow()

        await record_audit_log(
            self.session,
            action="source.update",
            resource_type="news_source",
            actor_id=actor.id,
            project_id=source.project_id,
            resource_id=source.id,
            ip_address=ip_address,
            details=changes,
        )
        await self.session.commit()
        await self.session.refresh(source)
        return source

    async def delete_source(
        self,
        source_id: UUID,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> None:
        source = await self.get_source(source_id)
        if source.project_id is not None:
            await assert_project_permission(
                self.session,
                user=actor,
                project_id=source.project_id,
                permission=PermissionCode.SOURCES_WRITE,
            )

        source.deleted_at = utcnow()
        source.enabled = False
        await record_audit_log(
            self.session,
            action="source.delete",
            resource_type="news_source",
            actor_id=actor.id,
            project_id=source.project_id,
            resource_id=source.id,
            ip_address=ip_address,
            details={"name": source.name},
        )
        await self.session.commit()

    async def list_runs(
        self,
        source_id: UUID,
        *,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[CollectionRun], int]:
        await self.get_source(source_id)
        return await self.repo.list_runs(source_id, page=page, page_size=page_size)

    @staticmethod
    def decrypt_auth_config(source: NewsSource) -> dict[str, Any] | None:
        if not source.auth_config_encrypted:
            return None
        raw = decrypt_secret(source.auth_config_encrypted)
        data = json.loads(raw)
        return data if isinstance(data, dict) else None
