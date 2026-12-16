import { PERMISSIONS, type PermissionCode } from "@/lib/rbac";

export type NavItemId =
  | "dashboard"
  | "news"
  | "trending"
  | "competitors"
  | "research"
  | "scripts"
  | "voices"
  | "videos"
  | "reviews"
  | "publishing"
  | "projects"
  | "sources"
  | "settings";

export interface NavItem {
  /** Key into the `nav.items` translations. */
  id: NavItemId;
  href: string;
  label: string;
  section: "Overview" | "Intelligence" | "Production" | "Operations";
  requiredPermissions: readonly PermissionCode[];
  phase: 1 | 2 | 3 | 4 | 5;
  description: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "dashboard",
    href: "/",
    label: "Dashboard",
    section: "Overview",
    requiredPermissions: [],
    phase: 1,
    description: "Newsroom pipeline health, active projects, and readiness.",
  },
  {
    id: "news",
    href: "/news",
    label: "News Feed",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.ARTICLES_READ],
    phase: 2,
    description: "Normalized RSS and permitted website articles.",
  },
  {
    id: "trending",
    href: "/trending",
    label: "Trending",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.EVENTS_READ],
    phase: 2,
    description: "Clustered semantic events and trend velocity scores.",
  },
  {
    id: "competitors",
    href: "/competitors",
    label: "Competitor Intel",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.SOCIAL_POSTS_READ],
    phase: 2,
    description: "Monitored KOL/KOC and competitor social activity.",
  },
  {
    id: "research",
    href: "/research",
    label: "Research",
    section: "Production",
    requiredPermissions: [PERMISSIONS.RESEARCH_READ],
    phase: 3,
    description: "Evidence verification, claim conflicts, and research notes.",
  },
  {
    id: "scripts",
    href: "/scripts",
    label: "Script Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.SCRIPTS_READ],
    phase: 3,
    description: "Structured scene-by-scene AI scripting and revisions.",
  },
  {
    id: "voices",
    href: "/voices",
    label: "Voice Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.VOICES_READ],
    phase: 4,
    description: "Multi-provider TTS synthesis and voice asset selection.",
  },
  {
    id: "videos",
    href: "/videos",
    label: "Video Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.VIDEOS_READ],
    phase: 4,
    description: "Template-driven FFmpeg/Remotion composition and renders.",
  },
  {
    id: "reviews",
    href: "/reviews",
    label: "Review Center",
    section: "Production",
    requiredPermissions: [PERMISSIONS.REVIEWS_READ],
    phase: 3,
    description: "Human-in-the-loop review gates and timestamped feedback.",
  },
  {
    id: "publishing",
    href: "/publishing",
    label: "Publishing",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.PUBLISHING_READ],
    phase: 5,
    description: "Channel delivery schedules, targets, and retry queues.",
  },
  {
    id: "projects",
    href: "/projects",
    label: "Projects",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.PROJECTS_READ],
    phase: 1,
    description: "Manage newsroom projects, output channels, and members.",
  },
  {
    id: "sources",
    href: "/sources",
    label: "Sources",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.SOURCES_READ],
    phase: 2,
    description: "RSS feeds, website APIs, and polling health monitor.",
  },
  {
    id: "settings",
    href: "/settings",
    label: "Settings",
    section: "Operations",
    requiredPermissions: [
      PERMISSIONS.USERS_READ,
      PERMISSIONS.ROLES_READ,
      PERMISSIONS.AUDIT_READ,
    ],
    phase: 1,
    description: "Users, RBAC role matrix, system health, and audit logs.",
  },
];
