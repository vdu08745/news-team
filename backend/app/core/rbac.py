from enum import StrEnum


class RoleName(StrEnum):
    ADMIN = "ADMIN"
    MANAGER = "MANAGER"
    RESEARCHER = "RESEARCHER"
    WRITER = "WRITER"
    EDITOR = "EDITOR"
    REVIEWER = "REVIEWER"
    PUBLISHER = "PUBLISHER"


class PermissionCode(StrEnum):
    # Users, RBAC & Audit
    USERS_READ = "users:read"
    USERS_WRITE = "users:write"
    ROLES_READ = "roles:read"
    AUDIT_READ = "audit:read"

    # Projects & Channels
    PROJECTS_READ = "projects:read"
    PROJECTS_WRITE = "projects:write"
    PROJECTS_MANAGE_MEMBERS = "projects:manage_members"
    CHANNELS_READ = "channels:read"
    CHANNELS_WRITE = "channels:write"

    # Sources & News Intelligence
    SOURCES_READ = "sources:read"
    SOURCES_WRITE = "sources:write"
    SOURCES_POLL = "sources:poll"
    ARTICLES_READ = "articles:read"
    SOCIAL_POSTS_READ = "social_posts:read"
    SOCIAL_POSTS_IMPORT = "social_posts:import"

    # Trends & Research
    EVENTS_READ = "events:read"
    EVENTS_VERIFY = "events:verify"
    RESEARCH_READ = "research:read"
    RESEARCH_WRITE = "research:write"
    CONTENT_SELECT = "content:select"

    # Scripts, Voices & Video Production
    SCRIPTS_READ = "scripts:read"
    SCRIPTS_WRITE = "scripts:write"
    VOICES_READ = "voices:read"
    VOICES_WRITE = "voices:write"
    VIDEOS_READ = "videos:read"
    VIDEOS_WRITE = "videos:write"
    MEDIA_WRITE = "media:write"

    # Reviews & Publishing
    REVIEWS_READ = "reviews:read"
    REVIEWS_DECIDE = "reviews:decide"
    REVIEWS_FINAL_APPROVE = "reviews:final_approve"
    COMMENTS_WRITE = "comments:write"
    PUBLISHING_READ = "publishing:read"
    PUBLISHING_WRITE = "publishing:write"
    PUBLISHING_EXECUTE = "publishing:execute"


ROLE_DESCRIPTIONS: dict[RoleName, str] = {
    RoleName.ADMIN: "Platform governance, global users, roles, system configuration, and audit logs.",
    RoleName.MANAGER: "Editorial operations, project/channel configuration, member roles, and final oversight.",
    RoleName.RESEARCHER: "Event triage, source verification, evidence linking, and research notes.",
    RoleName.WRITER: "Content selection, AI script generation, manual script editing, and revisions.",
    RoleName.EDITOR: "Voice synthesis, media management, video template configuration, and rendering.",
    RoleName.REVIEWER: "Quality, compliance, and editorial approval across review gates.",
    RoleName.PUBLISHER: "Publishing targets, scheduling, delivery monitoring, and retries.",
}

PERMISSION_DEFINITIONS: dict[PermissionCode, tuple[str, str]] = {
    PermissionCode.USERS_READ: ("users", "View user accounts"),
    PermissionCode.USERS_WRITE: ("users", "Create and manage user accounts"),
    PermissionCode.ROLES_READ: ("users", "View RBAC roles and permissions"),
    PermissionCode.AUDIT_READ: ("users", "View security and editorial audit logs"),
    PermissionCode.PROJECTS_READ: ("projects", "View projects"),
    PermissionCode.PROJECTS_WRITE: ("projects", "Create and update projects"),
    PermissionCode.PROJECTS_MANAGE_MEMBERS: ("projects", "Manage project member role assignments"),
    PermissionCode.CHANNELS_READ: ("projects", "View project channels"),
    PermissionCode.CHANNELS_WRITE: ("projects", "Create and update project channels"),
    PermissionCode.SOURCES_READ: ("sources", "View news and social sources"),
    PermissionCode.SOURCES_WRITE: ("sources", "Create and configure sources"),
    PermissionCode.SOURCES_POLL: ("sources", "Trigger manual source polling"),
    PermissionCode.ARTICLES_READ: ("news", "View ingested news articles"),
    PermissionCode.SOCIAL_POSTS_READ: ("news", "View ingested social posts"),
    PermissionCode.SOCIAL_POSTS_IMPORT: ("news", "Import competitor social posts"),
    PermissionCode.EVENTS_READ: ("trends", "View clustered events and trend scores"),
    PermissionCode.EVENTS_VERIFY: ("research", "Update event verification status"),
    PermissionCode.RESEARCH_READ: ("research", "View research notes and evidence"),
    PermissionCode.RESEARCH_WRITE: ("research", "Create and edit research notes"),
    PermissionCode.CONTENT_SELECT: ("research", "Promote events into channel content items"),
    PermissionCode.SCRIPTS_READ: ("scripts", "View scripts and revision history"),
    PermissionCode.SCRIPTS_WRITE: ("scripts", "Generate and edit scripts"),
    PermissionCode.VOICES_READ: ("voices", "View TTS voices and voice assets"),
    PermissionCode.VOICES_WRITE: ("voices", "Generate and manage voice assets"),
    PermissionCode.VIDEOS_READ: ("videos", "View video templates, projects, and render jobs"),
    PermissionCode.VIDEOS_WRITE: ("videos", "Edit video projects and trigger renders"),
    PermissionCode.MEDIA_WRITE: ("videos", "Upload and manage media assets"),
    PermissionCode.REVIEWS_READ: ("reviews", "View review queues and decisions"),
    PermissionCode.REVIEWS_DECIDE: ("reviews", "Submit review decisions (approve/revise/reject)"),
    PermissionCode.REVIEWS_FINAL_APPROVE: ("reviews", "Grant final publishing approval"),
    PermissionCode.COMMENTS_WRITE: ("reviews", "Post comments on content items and reviews"),
    PermissionCode.PUBLISHING_READ: ("publishing", "View publishing targets and job queues"),
    PermissionCode.PUBLISHING_WRITE: ("publishing", "Configure publishing targets and schedules"),
    PermissionCode.PUBLISHING_EXECUTE: ("publishing", "Execute or retry publishing jobs"),
}

ALL_PERMISSIONS: frozenset[PermissionCode] = frozenset(PermissionCode)

ROLE_PERMISSIONS: dict[RoleName, frozenset[PermissionCode]] = {
    RoleName.ADMIN: ALL_PERMISSIONS,
    RoleName.MANAGER: frozenset(
        p for p in ALL_PERMISSIONS if p != PermissionCode.USERS_WRITE
    ),
    RoleName.RESEARCHER: frozenset(
        {
            PermissionCode.PROJECTS_READ,
            PermissionCode.CHANNELS_READ,
            PermissionCode.SOURCES_READ,
            PermissionCode.ARTICLES_READ,
            PermissionCode.SOCIAL_POSTS_READ,
            PermissionCode.EVENTS_READ,
            PermissionCode.EVENTS_VERIFY,
            PermissionCode.RESEARCH_READ,
            PermissionCode.RESEARCH_WRITE,
            PermissionCode.CONTENT_SELECT,
            PermissionCode.REVIEWS_READ,
            PermissionCode.COMMENTS_WRITE,
        }
    ),
    RoleName.WRITER: frozenset(
        {
            PermissionCode.PROJECTS_READ,
            PermissionCode.CHANNELS_READ,
            PermissionCode.ARTICLES_READ,
            PermissionCode.EVENTS_READ,
            PermissionCode.RESEARCH_READ,
            PermissionCode.CONTENT_SELECT,
            PermissionCode.SCRIPTS_READ,
            PermissionCode.SCRIPTS_WRITE,
            PermissionCode.REVIEWS_READ,
            PermissionCode.COMMENTS_WRITE,
        }
    ),
    RoleName.EDITOR: frozenset(
        {
            PermissionCode.PROJECTS_READ,
            PermissionCode.CHANNELS_READ,
            PermissionCode.EVENTS_READ,
            PermissionCode.RESEARCH_READ,
            PermissionCode.SCRIPTS_READ,
            PermissionCode.VOICES_READ,
            PermissionCode.VOICES_WRITE,
            PermissionCode.VIDEOS_READ,
            PermissionCode.VIDEOS_WRITE,
            PermissionCode.MEDIA_WRITE,
            PermissionCode.REVIEWS_READ,
            PermissionCode.COMMENTS_WRITE,
        }
    ),
    RoleName.REVIEWER: frozenset(
        {
            PermissionCode.PROJECTS_READ,
            PermissionCode.CHANNELS_READ,
            PermissionCode.ARTICLES_READ,
            PermissionCode.EVENTS_READ,
            PermissionCode.EVENTS_VERIFY,
            PermissionCode.RESEARCH_READ,
            PermissionCode.SCRIPTS_READ,
            PermissionCode.VOICES_READ,
            PermissionCode.VIDEOS_READ,
            PermissionCode.REVIEWS_READ,
            PermissionCode.REVIEWS_DECIDE,
            PermissionCode.REVIEWS_FINAL_APPROVE,
            PermissionCode.COMMENTS_WRITE,
        }
    ),
    RoleName.PUBLISHER: frozenset(
        {
            PermissionCode.PROJECTS_READ,
            PermissionCode.CHANNELS_READ,
            PermissionCode.SCRIPTS_READ,
            PermissionCode.VOICES_READ,
            PermissionCode.VIDEOS_READ,
            PermissionCode.REVIEWS_READ,
            PermissionCode.COMMENTS_WRITE,
            PermissionCode.PUBLISHING_READ,
            PermissionCode.PUBLISHING_WRITE,
            PermissionCode.PUBLISHING_EXECUTE,
        }
    ),
}


def roles_have_permission(role_names: set[str], permission: PermissionCode) -> bool:
    """Return True if any role in role_names grants the requested permission."""
    for name in role_names:
        try:
            role_enum = RoleName(name)
        except ValueError:
            continue
        if permission in ROLE_PERMISSIONS.get(role_enum, frozenset()):
            return True
    return False
