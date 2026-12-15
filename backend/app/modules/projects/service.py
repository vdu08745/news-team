from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.core.rbac import PermissionCode, RoleName
from app.core.rbac_check import assert_project_permission
from app.models.identity import User
from app.models.projects import Channel, Project, ProjectMember
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import (
    ChannelCreate,
    ChannelUpdate,
    ProjectCreate,
    ProjectMemberAssign,
    ProjectMemberRead,
    ProjectUpdate,
)
from app.modules.users.repository import UserRepository
from app.modules.users.service import record_audit_log


class ProjectService:
    """Business logic for projects, project team memberships, and channels."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = ProjectRepository(session)
        self.user_repo = UserRepository(session)

    async def create_project(
        self,
        payload: ProjectCreate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> Project:
        existing = await self.repo.get_project_by_slug(payload.slug)
        if existing is not None:
            raise ConflictError(
                message="A project with this slug already exists",
                code="PROJECT_SLUG_EXISTS",
            )

        project = Project(
            name=payload.name.strip(),
            slug=payload.slug.strip().lower(),
            description=payload.description,
            default_language=payload.default_language,
            settings=payload.settings,
        )
        self.session.add(project)
        await self.session.flush()

        # Assign creator as MANAGER if not already superuser-only, ensuring project access.
        manager_role = await self.user_repo.get_role_by_name(RoleName.MANAGER.value)
        if manager_role is not None:
            self.session.add(
                ProjectMember(
                    project_id=project.id,
                    user_id=actor.id,
                    role_id=manager_role.id,
                )
            )

        await record_audit_log(
            self.session,
            action="project.create",
            resource_type="project",
            actor_id=actor.id,
            project_id=project.id,
            resource_id=project.id,
            ip_address=ip_address,
            details={"name": project.name, "slug": project.slug},
        )
        await self.session.commit()
        await self.session.refresh(project)
        return project

    async def list_projects(
        self,
        *,
        actor: User,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[Project], int]:
        scoped_user_id = None if actor.is_superuser else actor.id
        return await self.repo.list_projects(
            user_id=scoped_user_id, page=page, page_size=page_size
        )

    async def get_project(self, project_id: UUID) -> Project:
        project = await self.repo.get_project_by_id(project_id)
        if project is None:
            raise NotFoundError(message="Project not found", code="PROJECT_NOT_FOUND")
        return project

    async def update_project(
        self,
        project_id: UUID,
        payload: ProjectUpdate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> Project:
        project = await self.get_project(project_id)
        changes: dict[str, Any] = {}
        if payload.name is not None:
            project.name = payload.name.strip()
            changes["name"] = project.name
        if payload.description is not None:
            project.description = payload.description
            changes["description"] = True
        if payload.default_language is not None:
            project.default_language = payload.default_language
            changes["default_language"] = project.default_language
        if payload.settings is not None:
            project.settings = payload.settings
            changes["settings_updated"] = True
        if payload.is_active is not None:
            project.is_active = payload.is_active
            changes["is_active"] = project.is_active

        await record_audit_log(
            self.session,
            action="project.update",
            resource_type="project",
            actor_id=actor.id,
            project_id=project.id,
            resource_id=project.id,
            ip_address=ip_address,
            details=changes,
        )
        await self.session.commit()
        await self.session.refresh(project)
        return project

    async def list_members(self, project_id: UUID) -> list[ProjectMemberRead]:
        await self.get_project(project_id)
        members = await self.repo.list_project_members(project_id)
        return [
            ProjectMemberRead(
                id=m.id,
                project_id=m.project_id,
                user_id=m.user_id,
                user_email=m.user.email,
                user_full_name=m.user.full_name,
                role_id=m.role_id,
                role_name=m.role.name,
                created_at=m.created_at,
            )
            for m in members
            if m.user is not None and m.role is not None
        ]

    async def assign_member(
        self,
        project_id: UUID,
        payload: ProjectMemberAssign,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> ProjectMemberRead:
        await self.get_project(project_id)
        user = await self.user_repo.get_user_by_id(payload.user_id)
        if user is None:
            raise NotFoundError(message="User not found", code="USER_NOT_FOUND")
        role = await self.user_repo.get_role_by_name(payload.role_name.strip().upper())
        if role is None:
            raise NotFoundError(message="Role not found", code="ROLE_NOT_FOUND")

        existing = await self.repo.get_membership(project_id, user.id, role.id)
        if existing is not None:
            raise ConflictError(
                message="User already holds this role in the project",
                code="MEMBER_ROLE_EXISTS",
            )

        member = ProjectMember(
            project_id=project_id,
            user_id=user.id,
            role_id=role.id,
        )
        self.session.add(member)
        await self.session.flush()
        await record_audit_log(
            self.session,
            action="project.member.assign",
            resource_type="project_member",
            actor_id=actor.id,
            project_id=project_id,
            resource_id=member.id,
            ip_address=ip_address,
            details={"user_id": str(user.id), "role_name": role.name},
        )
        await self.session.commit()
        await self.session.refresh(member)
        return ProjectMemberRead(
            id=member.id,
            project_id=member.project_id,
            user_id=user.id,
            user_email=user.email,
            user_full_name=user.full_name,
            role_id=role.id,
            role_name=role.name,
            created_at=member.created_at,
        )

    async def remove_member(
        self,
        project_id: UUID,
        member_id: UUID,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> None:
        await self.get_project(project_id)
        member = await self.repo.get_membership_by_id(project_id, member_id)
        if member is None:
            raise NotFoundError(
                message="Project membership not found",
                code="MEMBER_NOT_FOUND",
            )
        details = {
            "user_id": str(member.user_id),
            "role_name": member.role.name if member.role else None,
        }
        await self.session.delete(member)
        await record_audit_log(
            self.session,
            action="project.member.remove",
            resource_type="project_member",
            actor_id=actor.id,
            project_id=project_id,
            resource_id=member_id,
            ip_address=ip_address,
            details=details,
        )
        await self.session.commit()

    async def list_channels(self, project_id: UUID) -> list[Channel]:
        await self.get_project(project_id)
        return await self.repo.list_channels(project_id)

    async def create_channel(
        self,
        project_id: UUID,
        payload: ChannelCreate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> Channel:
        await self.get_project(project_id)
        clean_name = payload.name.strip()
        existing = await self.repo.get_channel_by_name(project_id, clean_name)
        if existing is not None:
            raise ConflictError(
                message="A channel with this name already exists in the project",
                code="CHANNEL_NAME_EXISTS",
            )

        channel = Channel(
            project_id=project_id,
            name=clean_name,
            platform=payload.platform.value,
            default_aspect_ratio=payload.default_aspect_ratio.value,
            default_duration_sec=payload.default_duration_sec,
            brand_config=payload.brand_config,
        )
        self.session.add(channel)
        await self.session.flush()
        await record_audit_log(
            self.session,
            action="channel.create",
            resource_type="channel",
            actor_id=actor.id,
            project_id=project_id,
            resource_id=channel.id,
            ip_address=ip_address,
            details={"name": channel.name, "platform": channel.platform},
        )
        await self.session.commit()
        await self.session.refresh(channel)
        return channel

    async def update_channel(
        self,
        channel_id: UUID,
        payload: ChannelUpdate,
        *,
        actor: User,
        ip_address: str | None = None,
    ) -> Channel:
        channel = await self.repo.get_channel_by_id(channel_id)
        if channel is None:
            raise NotFoundError(message="Channel not found", code="CHANNEL_NOT_FOUND")

        await assert_project_permission(
            self.session,
            user=actor,
            project_id=channel.project_id,
            permission=PermissionCode.CHANNELS_WRITE,
        )

        changes: dict[str, Any] = {}
        if payload.name is not None:
            clean_name = payload.name.strip()
            if clean_name != channel.name:
                conflict = await self.repo.get_channel_by_name(
                    channel.project_id, clean_name
                )
                if conflict is not None and conflict.id != channel.id:
                    raise ConflictError(
                        message="A channel with this name already exists in the project",
                        code="CHANNEL_NAME_EXISTS",
                    )
                channel.name = clean_name
                changes["name"] = clean_name
        if payload.platform is not None:
            channel.platform = payload.platform.value
            changes["platform"] = channel.platform
        if payload.default_aspect_ratio is not None:
            channel.default_aspect_ratio = payload.default_aspect_ratio.value
            changes["default_aspect_ratio"] = channel.default_aspect_ratio
        if payload.default_duration_sec is not None:
            channel.default_duration_sec = payload.default_duration_sec
            changes["default_duration_sec"] = channel.default_duration_sec
        if payload.brand_config is not None:
            channel.brand_config = payload.brand_config
            changes["brand_config_updated"] = True
        if payload.is_active is not None:
            channel.is_active = payload.is_active
            changes["is_active"] = channel.is_active

        await record_audit_log(
            self.session,
            action="channel.update",
            resource_type="channel",
            actor_id=actor.id,
            project_id=channel.project_id,
            resource_id=channel.id,
            ip_address=ip_address,
            details=changes,
        )
        await self.session.commit()
        await self.session.refresh(channel)
        return channel
