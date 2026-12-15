from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.projects import AspectRatio, ChannelPlatform


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(
        min_length=2,
        max_length=120,
        pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
    )
    description: str | None = None
    default_language: str = Field(default="en", min_length=2, max_length=16)
    settings: dict[str, Any] = Field(default_factory=dict)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None
    default_language: str | None = Field(default=None, min_length=2, max_length=16)
    settings: dict[str, Any] | None = None
    is_active: bool | None = None


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    description: str | None = None
    default_language: str
    settings: dict[str, Any] = Field(default_factory=dict)
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ProjectMemberAssign(BaseModel):
    user_id: UUID
    role_name: str = Field(min_length=2, max_length=50)


class ProjectMemberRead(BaseModel):
    id: UUID
    project_id: UUID
    user_id: UUID
    user_email: str
    user_full_name: str
    role_id: UUID
    role_name: str
    created_at: datetime


class ChannelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    platform: ChannelPlatform
    default_aspect_ratio: AspectRatio = AspectRatio.PORTRAIT_9_16
    default_duration_sec: int = Field(default=60, ge=5, le=7200)
    brand_config: dict[str, Any] = Field(default_factory=dict)


class ChannelUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    platform: ChannelPlatform | None = None
    default_aspect_ratio: AspectRatio | None = None
    default_duration_sec: int | None = Field(default=None, ge=5, le=7200)
    brand_config: dict[str, Any] | None = None
    is_active: bool | None = None


class ChannelRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    name: str
    platform: str
    default_aspect_ratio: str
    default_duration_sec: int
    brand_config: dict[str, Any] = Field(default_factory=dict)
    is_active: bool
    created_at: datetime
    updated_at: datetime
