"use client";

import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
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
  const { t } = useI18n();
  return (
    <Badge variant={active ? "success" : "neutral"}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-muted-foreground/50"
        )}
      />
      {active ? t("common.labels.active") : t("common.labels.inactive")}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const { tx } = useI18n();
  return (
    <Badge variant={ROLE_VARIANTS[role] ?? "neutral"}>
      {tx(`common.roles.${role}`, humanize(role))}
    </Badge>
  );
}

export function PlatformBadge({ platform }: { platform: string }) {
  const { tx } = useI18n();
  return (
    <Badge variant={PLATFORM_VARIANTS[platform] ?? "neutral"}>
      {tx(`common.platforms.${platform}`, humanize(platform))}
    </Badge>
  );
}

export function AccessStatusBadge({ status }: { status: string }) {
  const { tx } = useI18n();
  return (
    <Badge variant={ACCESS_STATUS_VARIANTS[status] ?? "neutral"}>
      {tx(`common.accessStatus.${status}`, humanize(status))}
    </Badge>
  );
}

export function VerificationBadge({ status }: { status: string }) {
  const { tx } = useI18n();
  return (
    <Badge variant={VERIFICATION_VARIANTS[status] ?? "neutral"}>
      {tx(`common.verification.${status}`, humanize(status))}
    </Badge>
  );
}
