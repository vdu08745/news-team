"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  Layers,
  ShieldCheck,
  Tv,
  Users,
} from "lucide-react";

import { ActiveBadge, PlatformBadge, RoleBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  useProjectChannels,
  useProjectMembers,
} from "@/features/projects/hooks";
import { useBackendHealth } from "@/features/settings/hooks";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { NAV_ITEMS } from "@/lib/navigation";
import { PERMISSIONS } from "@/lib/rbac";

export function DashboardOverview() {
  const { t, tx } = useI18n();
  const { projects, activeProject, activeProjectId } = useActiveProject();
  const { user, permissions, can, canAny } = usePermissions();
  const healthQuery = useBackendHealth();

  const channelsQuery = useProjectChannels(activeProjectId);
  const membersQuery = useProjectMembers(activeProjectId);

  const channels = channelsQuery.data ?? [];
  const members = membersQuery.data ?? [];

  const activeProjectRoles = user?.is_superuser
    ? ["ADMIN"]
    : user?.projects.find((p) => p.project_id === activeProjectId)?.roles ??
      user?.global_roles ??
      [];

  const pipelineRoutes = NAV_ITEMS.filter((item) => item.href !== "/");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("dashboard.title")}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/projects">
            <Button variant="outline" size="sm">
              <FolderKanban className="h-3.5 w-3.5" />
              {t("dashboard.actions.projectsChannels")}
            </Button>
          </Link>
          {canAny([
            PERMISSIONS.USERS_READ,
            PERMISSIONS.ROLES_READ,
            PERMISSIONS.AUDIT_READ,
          ]) ? (
            <Link href="/settings">
              <Button size="sm">
                {t("nav.items.settings.label")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Top KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t("dashboard.kpi.projects")}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {projects.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {activeProject
                  ? t("dashboard.kpi.activeProject", { name: activeProject.name })
                  : t("dashboard.kpi.noneActive")}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-primary">
              <FolderKanban className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t("dashboard.kpi.channels")}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {activeProjectId ? channels.length : "—"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("dashboard.kpi.channelsHint")}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300">
              <Tv className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t("dashboard.kpi.team")}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {activeProjectId ? members.length : "—"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("dashboard.kpi.teamHint")}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t("dashboard.kpi.permissions")}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {permissions.size}
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {activeProjectRoles.map((role) => (
                  <RoleBadge key={role} role={role} />
                ))}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Infrastructure + Active Project Channels */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              {t("dashboard.health.title")}
            </CardTitle>
            <CardDescription>
              {t("dashboard.health.description")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {healthQuery.isLoading ? (
              <p className="text-xs text-muted-foreground">{t("dashboard.health.checking")}</p>
            ) : healthQuery.isError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {t("dashboard.health.unreachable")}
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {Object.entries(healthQuery.data?.checks ?? {}).map(
                  ([service, status]) => {
                    const ok = status === "ok";
                    return (
                      <div
                        key={service}
                        className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2.5"
                      >
                        <span className="text-xs font-semibold uppercase text-foreground/90">
                          {tx(`dashboard.health.services.${service}`, service)}
                        </span>
                        <Badge variant={ok ? "success" : "danger"}>
                          {ok ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : null}
                          {tx(`dashboard.health.statuses.${status}`, status)}
                        </Badge>
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>{t("dashboard.channels.title")}</CardTitle>
              <CardDescription>
                {activeProject
                  ? `${activeProject.name} (${activeProject.slug})`
                  : t("dashboard.channels.noProjectHint")}
              </CardDescription>
            </div>
            {can(PERMISSIONS.PROJECTS_READ) ? (
              <Link href="/projects">
                <Button variant="outline" size="sm">
                  {t("common.actions.manage")}
                </Button>
              </Link>
            ) : null}
          </CardHeader>
          <CardContent>
            {!activeProject ? (
              <p className="text-xs text-muted-foreground">
                {t("dashboard.channels.noProject")}
              </p>
            ) : channels.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("dashboard.channels.empty", { name: activeProject.name })}
              </p>
            ) : (
              <div className="space-y-2">
                {channels.slice(0, 4).map((channel) => (
                  <div
                    key={channel.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-foreground">
                        {channel.name}
                      </span>
                      <PlatformBadge platform={channel.platform} />
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <span className="font-mono">
                        {channel.default_aspect_ratio}
                      </span>
                      <ActiveBadge active={channel.is_active} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Pipeline Navigation Map */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            {t("dashboard.modules.title")}
          </CardTitle>
          <CardDescription>
            {t("dashboard.modules.description", { count: NAV_ITEMS.length })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pipelineRoutes
              .filter((item) => canAny(item.requiredPermissions))
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group rounded-lg border border-border p-3.5 transition-colors hover:border-primary/40 hover:bg-muted/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground group-hover:text-primary">
                      {t(`nav.items.${item.id}.label` as MessageKey)}
                    </span>
                    <Badge variant={item.phase === 1 ? "success" : "neutral"}>
                      {item.phase === 1
                        ? t("dashboard.modules.live")
                        : t("dashboard.modules.phase", { phase: item.phase })}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(`nav.items.${item.id}.description` as MessageKey)}
                  </p>
                </Link>
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
