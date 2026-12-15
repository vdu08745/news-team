from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AuthenticationError, ConflictError, NotFoundError
from app.core.logging import request_id_ctx
from app.core.rbac import ALL_PERMISSIONS, RoleName
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.identity import AuditLog, RefreshToken, Role, User
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import (
    ProjectRoleSummary,
    TokenResponse,
    UserCreate,
    UserMeResponse,
    UserUpdate,
)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


async def record_audit_log(
    session: AsyncSession,
    *,
    action: str,
    resource_type: str,
    actor_id: UUID | None = None,
    project_id: UUID | None = None,
    resource_id: UUID | None = None,
    ip_address: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    """Append an immutable audit log entry in the current transaction."""
    entry = AuditLog(
        actor_id=actor_id,
        project_id=project_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        ip_address=ip_address,
        request_id=request_id_ctx.get(),
        details=details or {},
    )
    session.add(entry)
    return entry


class AuthService:
    """Handles authentication, JWT issuance, and refresh token rotation."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = UserRepository(session)

    async def login(
        self, *, email: str, password: str, ip_address: str | None = None
    ) -> TokenResponse:
        user = await self.repo.get_user_by_email(email)
        if user is None or not verify_password(password, user.password_hash):
            raise AuthenticationError(
                message="Invalid email or password",
                code="INVALID_CREDENTIALS",
            )
        if not user.is_active:
            raise AuthenticationError(
                message="User account is disabled",
                code="USER_DISABLED",
            )

        now = datetime.now(UTC)
        user.last_login_at = now
        token_pair = await self._issue_tokens(user, now=now)
        await record_audit_log(
            self.session,
            action="user.login",
            resource_type="user",
            actor_id=user.id,
            resource_id=user.id,
            ip_address=ip_address,
            details={"email": user.email},
        )
        await self.session.commit()
        return token_pair

    async def refresh(
        self, *, raw_refresh_token: str, ip_address: str | None = None
    ) -> TokenResponse:
        token_hash = hash_token(raw_refresh_token)
        stored = await self.repo.get_refresh_token_by_hash(token_hash)
        if stored is None:
            raise AuthenticationError(
                message="Invalid refresh token",
                code="INVALID_REFRESH_TOKEN",
            )

        now = datetime.now(UTC)
        if stored.revoked_at is not None:
            # Refresh token reuse detected — revoke all active sessions for safety.
            await self.repo.revoke_all_user_refresh_tokens(stored.user_id, now)
            await record_audit_log(
                self.session,
                action="user.refresh_reuse_detected",
                resource_type="user",
                actor_id=stored.user_id,
                resource_id=stored.user_id,
                ip_address=ip_address,
            )
            await self.session.commit()
            raise AuthenticationError(
                message="Refresh token has been revoked",
                code="REFRESH_TOKEN_REVOKED",
            )

        if _as_utc(stored.expires_at) <= now:
            raise AuthenticationError(
                message="Refresh token has expired",
                code="REFRESH_TOKEN_EXPIRED",
            )

        user = await self.repo.get_user_by_id(stored.user_id)
        if user is None or not user.is_active:
            raise AuthenticationError(
                message="User account is unavailable",
                code="USER_DISABLED",
            )

        stored.revoked_at = now
        token_pair = await self._issue_tokens(user, now=now)
        await self.session.commit()
        return token_pair

    async def logout(
        self,
        *,
        raw_refresh_token: str,
        actor_id: UUID | None = None,
        ip_address: str | None = None,
    ) -> None:
        stored = await self.repo.get_refresh_token_by_hash(hash_token(raw_refresh_token))
        if stored is not None and stored.revoked_at is None:
            stored.revoked_at = datetime.now(UTC)
            await record_audit_log(
                self.session,
                action="user.logout",
                resource_type="user",
                actor_id=actor_id or stored.user_id,
                resource_id=stored.user_id,
                ip_address=ip_address,
            )
            await self.session.commit()

    async def _issue_tokens(self, user: User, *, now: datetime) -> TokenResponse:
        settings = get_settings()
        access_token, expires_in = create_access_token(
            user_id=str(user.id),
            email=user.email,
            is_superuser=user.is_superuser,
        )
        raw_refresh = generate_refresh_token()
        refresh_record = RefreshToken(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
        )
        self.session.add(refresh_record)
        return TokenResponse(
            access_token=access_token,
            refresh_token=raw_refresh,
            expires_in=expires_in,
        )


class UserService:
    """Handles user management, RBAC metadata, and audit queries."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = UserRepository(session)

    async def get_me(self, user: User) -> UserMeResponse:
        memberships = await self.repo.get_user_memberships_with_roles(user.id)
        by_project: dict[UUID, dict[str, Any]] = {}
        global_roles: set[str] = set()
        if user.is_superuser:
            global_roles.add(RoleName.ADMIN.value)

        for membership in memberships:
            if membership.project is None or membership.project.deleted_at is not None:
                continue
            if membership.role is not None:
                global_roles.add(membership.role.name)
            entry = by_project.setdefault(
                membership.project_id,
                {
                    "project": membership.project,
                    "roles": set(),
                    "permissions": set(),
                },
            )
            if membership.role is not None:
                entry["roles"].add(membership.role.name)
                for perm in membership.role.permissions:
                    entry["permissions"].add(perm.code)

        project_summaries = [
            ProjectRoleSummary(
                project_id=pid,
                project_name=data["project"].name,
                project_slug=data["project"].slug,
                roles=sorted(data["roles"]),
                permissions=sorted(
                    p.value for p in ALL_PERMISSIONS
                )
                if user.is_superuser
                else sorted(data["permissions"]),
            )
            for pid, data in by_project.items()
        ]
        project_summaries.sort(key=lambda item: item.project_name.lower())

        return UserMeResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            is_active=user.is_active,
            is_superuser=user.is_superuser,
            last_login_at=user.last_login_at,
            created_at=user.created_at,
            updated_at=user.updated_at,
            global_roles=sorted(global_roles),
            projects=project_summaries,
        )

    async def create_user(
        self,
        payload: UserCreate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> User:
        normalized_email = payload.email.strip().lower()
        existing = await self.repo.get_user_by_email(normalized_email)
        if existing is not None:
            raise ConflictError(
                message="A user with this email already exists",
                code="EMAIL_ALREADY_EXISTS",
            )

        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            password_hash=hash_password(payload.password),
            is_active=payload.is_active,
            is_superuser=payload.is_superuser,
        )
        self.session.add(user)
        await self.session.flush()
        await record_audit_log(
            self.session,
            action="user.create",
            resource_type="user",
            actor_id=actor.id,
            resource_id=user.id,
            ip_address=ip_address,
            details={"email": user.email, "is_superuser": user.is_superuser},
        )
        await self.session.commit()
        await self.session.refresh(user)
        return user

    async def list_users(
        self,
        *,
        search: str | None = None,
        is_active: bool | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[User], int]:
        return await self.repo.list_users(
            search=search, is_active=is_active, page=page, page_size=page_size
        )

    async def update_user(
        self,
        user_id: UUID,
        payload: UserUpdate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> User:
        user = await self.repo.get_user_by_id(user_id)
        if user is None:
            raise NotFoundError(message="User not found", code="USER_NOT_FOUND")

        changes: dict[str, Any] = {}
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
            changes["full_name"] = user.full_name
        if payload.password is not None:
            user.password_hash = hash_password(payload.password)
            changes["password_changed"] = True
        if payload.is_active is not None:
            user.is_active = payload.is_active
            changes["is_active"] = user.is_active
            if not payload.is_active:
                await self.repo.revoke_all_user_refresh_tokens(
                    user.id, datetime.now(UTC)
                )
        if payload.is_superuser is not None:
            user.is_superuser = payload.is_superuser
            changes["is_superuser"] = user.is_superuser

        await record_audit_log(
            self.session,
            action="user.update",
            resource_type="user",
            actor_id=actor.id,
            resource_id=user.id,
            ip_address=ip_address,
            details=changes,
        )
        await self.session.commit()
        await self.session.refresh(user)
        return user

    async def list_roles(self) -> list[Role]:
        return await self.repo.list_roles()

    async def list_audit_logs(
        self,
        *,
        project_id: UUID | None = None,
        actor_id: UUID | None = None,
        action: str | None = None,
        page: int = 1,
        page_size: int = 25,
    ):
        return await self.repo.list_audit_logs(
            project_id=project_id,
            actor_id=actor_id,
            action=action,
            page=page,
            page_size=page_size,
        )
