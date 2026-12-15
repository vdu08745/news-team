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
import { NAV_ITEMS } from "@/lib/navigation";
import { PERMISSIONS } from "@/lib/rbac";

export function DashboardOverview() {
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Newsroom Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Phase 1 Foundation live — manage projects, channels, team roles, and
            monitor service readiness.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/projects">
            <Button variant="outline" size="sm">
              <FolderKanban className="h-3.5 w-3.5" />
              Projects &amp; Channels
            </Button>
          </Link>
          {canAny([
            PERMISSIONS.USERS_READ,
            PERMISSIONS.ROLES_READ,
            PERMISSIONS.AUDIT_READ,
          ]) ? (
            <Link href="/settings">
              <Button size="sm">
                Settings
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
              <p className="text-xs font-medium text-slate-500">
                Accessible Projects
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {projects.length}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeProject ? `Active: ${activeProject.name}` : "None active"}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FolderKanban className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Project Channels
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {activeProjectId ? channels.length : "—"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Output streams configured
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Tv className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Assigned Team
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {activeProjectId ? members.length : "—"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Project-scoped role bindings
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between py-5">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Effective Permissions
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {permissions.size}
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {activeProjectRoles.map((role) => (
                  <RoleBadge key={role} role={role} />
                ))}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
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
              <Activity className="h-4 w-4 text-indigo-600" />
              Backend Readiness (/health/ready)
            </CardTitle>
            <CardDescription>
              Live status of PostgreSQL (pgvector), Redis, and S3/MinIO storage.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {healthQuery.isLoading ? (
              <p className="text-xs text-slate-500">Checking services...</p>
            ) : healthQuery.isError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                Could not reach backend `/health/ready`. Verify the FastAPI
                server is running on port 8000.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {Object.entries(healthQuery.data?.checks ?? {}).map(
                  ([service, status]) => {
                    const ok = status === "ok";
                    return (
                      <div
                        key={service}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                      >
                        <span className="text-xs font-semibold uppercase text-slate-700">
                          {service}
                        </span>
                        <Badge variant={ok ? "success" : "danger"}>
                          {ok ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : null}
                          {status}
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
              <CardTitle>Active Project Channels</CardTitle>
              <CardDescription>
                {activeProject
                  ? `${activeProject.name} (${activeProject.slug})`
                  : "Select or create a project to configure output channels."}
              </CardDescription>
            </div>
            {can(PERMISSIONS.PROJECTS_READ) ? (
              <Link href="/projects">
                <Button variant="outline" size="sm">
                  Manage
                </Button>
              </Link>
            ) : null}
          </CardHeader>
          <CardContent>
            {!activeProject ? (
              <p className="text-xs text-slate-500">
                No project selected. Visit Projects to create your first newsroom
                brand.
              </p>
            ) : channels.length === 0 ? (
              <p className="text-xs text-slate-500">
                No channels added yet for {activeProject.name}.
              </p>
            ) : (
              <div className="space-y-2">
                {channels.slice(0, 4).map((channel) => (
                  <div
                    key={channel.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-slate-900">
                        {channel.name}
                      </span>
                      <PlatformBadge platform={channel.platform} />
                    </div>
                    <div className="flex items-center gap-2 text-slate-500">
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
            <Layers className="h-4 w-4 text-indigo-600" />
            Newsroom Modules &amp; Roadmap
          </CardTitle>
          <CardDescription>
            All 13 workspace routes scaffolded with RBAC-aware navigation.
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
                  className="group rounded-lg border border-slate-200 p-3.5 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                      {item.label}
                    </span>
                    <Badge variant={item.phase === 1 ? "success" : "neutral"}>
                      {item.phase === 1 ? "Live" : `Phase ${item.phase}`}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {item.description}
                  </p>
                </Link>
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
