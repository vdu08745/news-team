import { Badge, type BadgeProps } from "@/components/ui/badge";

const ROLE_VARIANTS: Record<string, BadgeProps["variant"]> = {
  ADMIN: "purple",
  MANAGER: "info",
  RESEARCHER: "success",
  WRITER: "warning",
  EDITOR: "info",
  REVIEWER: "purple",
  PUBLISHER: "success",
};

const PLATFORM_VARIANTS: Record<string, BadgeProps["variant"]> = {
  YOUTUBE: "danger",
  TIKTOK: "neutral",
  FACEBOOK: "info",
  INSTAGRAM: "purple",
  RSS: "warning",
  WEB: "info",
  X: "neutral",
  GENERIC: "neutral",
};

const ACCESS_STATUS_VARIANTS: Record<string, BadgeProps["variant"]> = {
  ACTIVE: "success",
  RATE_LIMITED: "warning",
  AUTH_REQUIRED: "warning",
  DISABLED: "neutral",
  ERROR: "danger",
  UNSUPPORTED: "neutral",
};

const VERIFICATION_VARIANTS: Record<string, BadgeProps["variant"]> = {
  UNVERIFIED: "neutral",
  CORROBORATED: "info",
  CONFIRMED: "success",
  DISPUTED: "danger",
};

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? "success" : "neutral"}>
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {active ? "Active" : "Inactive"}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: string }) {
  return <Badge variant={ROLE_VARIANTS[role] ?? "neutral"}>{role}</Badge>;
}

export function PlatformBadge({ platform }: { platform: string }) {
  return (
    <Badge variant={PLATFORM_VARIANTS[platform] ?? "neutral"}>
      {platform}
    </Badge>
  );
}

export function AccessStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={ACCESS_STATUS_VARIANTS[status] ?? "neutral"}>
      {status}
    </Badge>
  );
}

export function VerificationBadge({ status }: { status: string }) {
  return (
    <Badge variant={VERIFICATION_VARIANTS[status] ?? "neutral"}>
      {status}
    </Badge>
  );
}
