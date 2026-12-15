import { PERMISSIONS, type PermissionCode } from "@/lib/rbac";

export interface NavItem {
  href: string;
  label: string;
  section: "Overview" | "Intelligence" | "Production" | "Operations";
  requiredPermissions: readonly PermissionCode[];
  phase: 1 | 2 | 3 | 4 | 5;
  description: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Dashboard",
    section: "Overview",
    requiredPermissions: [],
    phase: 1,
    description: "Newsroom pipeline health, active projects, and readiness.",
  },
  {
    href: "/news",
    label: "News Feed",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.ARTICLES_READ],
    phase: 2,
    description: "Normalized RSS and permitted website articles.",
  },
  {
    href: "/trending",
    label: "Trending",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.EVENTS_READ],
    phase: 2,
    description: "Clustered semantic events and trend velocity scores.",
  },
  {
    href: "/competitors",
    label: "Competitor Intel",
    section: "Intelligence",
    requiredPermissions: [PERMISSIONS.SOCIAL_POSTS_READ],
    phase: 2,
    description: "Monitored KOL/KOC and competitor social activity.",
  },
  {
    href: "/research",
    label: "Research",
    section: "Production",
    requiredPermissions: [PERMISSIONS.RESEARCH_READ],
    phase: 3,
    description: "Evidence verification, claim conflicts, and research notes.",
  },
  {
    href: "/scripts",
    label: "Script Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.SCRIPTS_READ],
    phase: 3,
    description: "Structured scene-by-scene AI scripting and revisions.",
  },
  {
    href: "/voices",
    label: "Voice Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.VOICES_READ],
    phase: 4,
    description: "Multi-provider TTS synthesis and voice asset selection.",
  },
  {
    href: "/videos",
    label: "Video Studio",
    section: "Production",
    requiredPermissions: [PERMISSIONS.VIDEOS_READ],
    phase: 4,
    description: "Template-driven FFmpeg/Remotion composition and renders.",
  },
  {
    href: "/reviews",
    label: "Review Center",
    section: "Production",
    requiredPermissions: [PERMISSIONS.REVIEWS_READ],
    phase: 3,
    description: "Human-in-the-loop review gates and timestamped feedback.",
  },
  {
    href: "/publishing",
    label: "Publishing",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.PUBLISHING_READ],
    phase: 5,
    description: "Channel delivery schedules, targets, and retry queues.",
  },
  {
    href: "/projects",
    label: "Projects",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.PROJECTS_READ],
    phase: 1,
    description: "Manage newsroom projects, output channels, and members.",
  },
  {
    href: "/sources",
    label: "Sources",
    section: "Operations",
    requiredPermissions: [PERMISSIONS.SOURCES_READ],
    phase: 2,
    description: "RSS feeds, website APIs, and polling health monitor.",
  },
  {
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
