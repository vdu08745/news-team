import type { UserMeResponse } from "@/types/api";

export const ROLE_NAMES = [
  "ADMIN",
  "MANAGER",
  "RESEARCHER",
  "WRITER",
  "EDITOR",
  "REVIEWER",
  "PUBLISHER",
] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

export const PERMISSIONS = {
  USERS_READ: "users:read",
  USERS_WRITE: "users:write",
  ROLES_READ: "roles:read",
  AUDIT_READ: "audit:read",

  PROJECTS_READ: "projects:read",
  PROJECTS_WRITE: "projects:write",
  PROJECTS_MANAGE_MEMBERS: "projects:manage_members",
  CHANNELS_READ: "channels:read",
  CHANNELS_WRITE: "channels:write",

  SOURCES_READ: "sources:read",
  SOURCES_WRITE: "sources:write",
  SOURCES_POLL: "sources:poll",
  ARTICLES_READ: "articles:read",
  SOCIAL_POSTS_READ: "social_posts:read",
  SOCIAL_POSTS_IMPORT: "social_posts:import",

  EVENTS_READ: "events:read",
  EVENTS_VERIFY: "events:verify",
  RESEARCH_READ: "research:read",
  RESEARCH_WRITE: "research:write",
  CONTENT_SELECT: "content:select",

  SCRIPTS_READ: "scripts:read",
  SCRIPTS_WRITE: "scripts:write",
  VOICES_READ: "voices:read",
  VOICES_WRITE: "voices:write",
  VIDEOS_READ: "videos:read",
  VIDEOS_WRITE: "videos:write",
  MEDIA_WRITE: "media:write",

  REVIEWS_READ: "reviews:read",
  REVIEWS_DECIDE: "reviews:decide",
  REVIEWS_FINAL_APPROVE: "reviews:final_approve",
  COMMENTS_WRITE: "comments:write",
  PUBLISHING_READ: "publishing:read",
  PUBLISHING_WRITE: "publishing:write",
  PUBLISHING_EXECUTE: "publishing:execute",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSION_VALUES: PermissionCode[] = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<RoleName, ReadonlySet<PermissionCode>> = {
  ADMIN: new Set(ALL_PERMISSION_VALUES),
  MANAGER: new Set(
    ALL_PERMISSION_VALUES.filter((perm) => perm !== PERMISSIONS.USERS_WRITE)
  ),
  RESEARCHER: new Set([
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CHANNELS_READ,
    PERMISSIONS.SOURCES_READ,
    PERMISSIONS.ARTICLES_READ,
    PERMISSIONS.SOCIAL_POSTS_READ,
    PERMISSIONS.EVENTS_READ,
    PERMISSIONS.EVENTS_VERIFY,
    PERMISSIONS.RESEARCH_READ,
    PERMISSIONS.RESEARCH_WRITE,
    PERMISSIONS.CONTENT_SELECT,
    PERMISSIONS.REVIEWS_READ,
    PERMISSIONS.COMMENTS_WRITE,
  ]),
  WRITER: new Set([
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CHANNELS_READ,
    PERMISSIONS.ARTICLES_READ,
    PERMISSIONS.EVENTS_READ,
    PERMISSIONS.RESEARCH_READ,
    PERMISSIONS.CONTENT_SELECT,
    PERMISSIONS.SCRIPTS_READ,
    PERMISSIONS.SCRIPTS_WRITE,
    PERMISSIONS.REVIEWS_READ,
    PERMISSIONS.COMMENTS_WRITE,
  ]),
  EDITOR: new Set([
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CHANNELS_READ,
    PERMISSIONS.EVENTS_READ,
    PERMISSIONS.RESEARCH_READ,
    PERMISSIONS.SCRIPTS_READ,
    PERMISSIONS.VOICES_READ,
    PERMISSIONS.VOICES_WRITE,
    PERMISSIONS.VIDEOS_READ,
    PERMISSIONS.VIDEOS_WRITE,
    PERMISSIONS.MEDIA_WRITE,
    PERMISSIONS.REVIEWS_READ,
    PERMISSIONS.COMMENTS_WRITE,
  ]),
  REVIEWER: new Set([
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CHANNELS_READ,
    PERMISSIONS.ARTICLES_READ,
    PERMISSIONS.EVENTS_READ,
    PERMISSIONS.EVENTS_VERIFY,
    PERMISSIONS.RESEARCH_READ,
    PERMISSIONS.SCRIPTS_READ,
    PERMISSIONS.VOICES_READ,
    PERMISSIONS.VIDEOS_READ,
    PERMISSIONS.REVIEWS_READ,
    PERMISSIONS.REVIEWS_DECIDE,
    PERMISSIONS.REVIEWS_FINAL_APPROVE,
    PERMISSIONS.COMMENTS_WRITE,
  ]),
  PUBLISHER: new Set([
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CHANNELS_READ,
    PERMISSIONS.SCRIPTS_READ,
    PERMISSIONS.VOICES_READ,
    PERMISSIONS.VIDEOS_READ,
    PERMISSIONS.REVIEWS_READ,
    PERMISSIONS.COMMENTS_WRITE,
    PERMISSIONS.PUBLISHING_READ,
    PERMISSIONS.PUBLISHING_WRITE,
    PERMISSIONS.PUBLISHING_EXECUTE,
  ]),
};

/**
 * Mirrors backend RBAC evaluation for UI visibility only.
 * Actual enforcement always happens at FastAPI dependencies.
 */
export function getEffectivePermissions(
  user: UserMeResponse | null | undefined,
  activeProjectId?: string | null
): Set<string> {
  if (!user) {
    return new Set();
  }
  if (user.is_superuser) {
    return new Set(ALL_PERMISSION_VALUES);
  }

  const perms = new Set<string>();

  if (activeProjectId) {
    const projectSummary = user.projects.find(
      (p) => p.project_id === activeProjectId
    );
    if (projectSummary) {
      for (const perm of projectSummary.permissions) {
        perms.add(perm);
      }
      return perms;
    }
  }

  for (const role of user.global_roles) {
    const roleSet = ROLE_PERMISSIONS[role as RoleName];
    if (roleSet) {
      for (const perm of roleSet) {
        perms.add(perm);
      }
    }
  }

  for (const project of user.projects) {
    for (const perm of project.permissions) {
      perms.add(perm);
    }
  }

  return perms;
}

export function hasPermission(
  user: UserMeResponse | null | undefined,
  permission: PermissionCode,
  activeProjectId?: string | null
): boolean {
  return getEffectivePermissions(user, activeProjectId).has(permission);
}

export function hasAnyPermission(
  user: UserMeResponse | null | undefined,
  permissions: readonly PermissionCode[],
  activeProjectId?: string | null
): boolean {
  if (permissions.length === 0) {
    return true;
  }
  const effective = getEffectivePermissions(user, activeProjectId);
  return permissions.some((perm) => effective.has(perm));
}
