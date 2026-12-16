import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type BadgeVariant = ComponentProps<typeof Badge>["variant"];

const ROLE_VARIANTS: Record<string, BadgeVariant> = {
  ADMIN: "purple",
  MANAGER: "info",
  RESEARCHER: "success",
  WRITER: "warning",
  EDITOR: "info",
  REVIEWER: "purple",
  PUBLISHER: "success",
};

const PLATFORM_VARIANTS: Record<string, BadgeVariant> = {
  YOUTUBE: "danger",
  TIKTOK: "neutral",
  FACEBOOK: "info",
  INSTAGRAM: "purple",
  RSS: "warning",
  WEB: "info",
  X: "neutral",
  GENERIC: "neutral",
};

const ACCESS_STATUS_VARIANTS: Record<string, BadgeVariant> = {
  ACTIVE: "success",
  RATE_LIMITED: "warning",
  AUTH_REQUIRED: "warning",
  DISABLED: "neutral",
  ERROR: "danger",
  UNSUPPORTED: "neutral",
};

const VERIFICATION_VARIANTS: Record<string, BadgeVariant> = {
  UNVERIFIED: "neutral",
  CORROBORATED: "info",
  CONFIRMED: "success",
  DISPUTED: "danger",
};

function humanize(value: string): string {
  return value.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? "success" : "neutral"}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-muted-foreground/50"
        )}
      />
      {active ? "Active" : "Inactive"}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: string }) {
  return <Badge variant={ROLE_VARIANTS[role] ?? "neutral"}>{humanize(role)}</Badge>;
}

export function PlatformBadge({ platform }: { platform: string }) {
  return (
    <Badge variant={PLATFORM_VARIANTS[platform] ?? "neutral"}>
      {platform === "RSS" || platform === "X" || platform === "WEB" ? platform : humanize(platform)}
    </Badge>
  );
}

export function AccessStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={ACCESS_STATUS_VARIANTS[status] ?? "neutral"}>{humanize(status)}</Badge>
  );
}

export function VerificationBadge({ status }: { status: string }) {
  return (
    <Badge variant={VERIFICATION_VARIANTS[status] ?? "neutral"}>{humanize(status)}</Badge>
  );
}
