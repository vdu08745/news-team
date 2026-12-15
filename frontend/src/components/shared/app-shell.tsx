"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  SearchCheck,
  Send,
  Settings,
  TrendingUp,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { RoleBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useBackendHealth } from "@/features/settings/hooks";
import {
  useActiveProject,
  useAuthHydration,
  useCurrentUser,
  useLogout,
  usePermissions,
} from "@/hooks/use-auth";
import { NAV_ITEMS, type NavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

const ICON_MAP: Record<string, LucideIcon> = {
  "/": LayoutDashboard,
  "/news": Newspaper,
  "/trending": TrendingUp,
  "/competitors": Users,
  "/research": SearchCheck,
  "/scripts": FileText,
  "/voices": Mic,
  "/videos": Video,
  "/reviews": ClipboardCheck,
  "/publishing": Send,
  "/projects": FolderKanban,
  "/sources": Radio,
  "/settings": Settings,
};

const SECTIONS: NavItem["section"][] = [
  "Overview",
  "Intelligence",
  "Production",
  "Operations",
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useAuthHydration();
  const accessToken = useAuthStore((s) => s.accessToken);
  const sidebarCollapsed = useWorkspaceStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useWorkspaceStore((s) => s.toggleSidebar);

  const userQuery = useCurrentUser();
  const logoutMutation = useLogout();
  const { projects, activeProjectId, setActiveProjectId } = useActiveProject();
  const { canAny } = usePermissions();
  const healthQuery = useBackendHealth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (hydrated && !accessToken) {
      router.replace("/login");
    }
  }, [hydrated, accessToken, router]);

  useEffect(() => {
    if (userQuery.isError) {
      router.replace("/login");
    }
  }, [userQuery.isError, router]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  if (!hydrated || !accessToken || userQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-sm text-slate-600">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <span>Loading newsroom workspace...</span>
        </div>
      </div>
    );
  }

  const user = userQuery.data;
  if (!user) {
    return null;
  }

  const activeProjectRoles = user.projects.find(
    (p) => p.project_id === activeProjectId
  )?.roles;
  const displayedRoles = user.is_superuser
    ? ["ADMIN"]
    : activeProjectRoles?.length
      ? activeProjectRoles
      : user.global_roles;

  const visibleItems = NAV_ITEMS.filter((item) =>
    canAny(item.requiredPermissions)
  );

  const handleSignOut = async () => {
    await logoutMutation.mutateAsync();
    router.replace("/login");
  };

  const renderNavContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex h-14 items-center justify-between border-b border-slate-800 px-3.5">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Newspaper className="h-4 w-4" />
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                AI Newsroom
              </p>
              <p className="truncate text-[11px] text-slate-400">
                Production OS
              </p>
            </div>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={toggleSidebar}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex cursor-pointer"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {SECTIONS.map((section) => {
          const sectionItems = visibleItems.filter(
            (item) => item.section === section
          );
          if (sectionItems.length === 0) {
            return null;
          }
          return (
            <div key={section} className="space-y-1">
              {!collapsed ? (
                <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {section}
                </p>
              ) : null}
              {sectionItems.map((item) => {
                const Icon = ICON_MAP[item.href] ?? LayoutDashboard;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                    )}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? (
                        <span className="truncate">{item.label}</span>
                      ) : null}
                    </span>
                    {!collapsed && item.phase > 1 ? (
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                          isActive
                            ? "bg-indigo-500 text-white"
                            : "bg-slate-800 text-slate-400"
                        )}
                      >
                        P{item.phase}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-3">
        {!collapsed ? (
          <div className="space-y-2 rounded-lg bg-slate-900 p-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {user.full_name}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {user.email}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {displayedRoles.map((role) => (
                <RoleBadge key={role} role={role} />
              ))}
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-white">
              {user.full_name.slice(0, 2).toUpperCase()}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-slate-800 lg:block transition-all duration-200",
          sidebarCollapsed ? "w-16" : "w-64"
        )}
      >
        <div className="sticky top-0 h-screen">
          {renderNavContent(sidebarCollapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="fixed inset-0 bg-slate-950/60" />
          <div
            className="relative z-10 w-64 max-w-[80vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-2 top-3 z-20 rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            {renderNavContent(false)}
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                Project:
              </span>
              <Select
                aria-label="Active project switcher"
                className="h-8 w-44 text-xs sm:w-56"
                value={activeProjectId ?? ""}
                onChange={(e) =>
                  setActiveProjectId(e.target.value ? e.target.value : null)
                }
              >
                {projects.length === 0 ? (
                  <option value="">No projects yet</option>
                ) : (
                  projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.name} ({proj.slug})
                    </option>
                  ))
                )}
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs sm:flex"
              title={
                healthQuery.data
                  ? `API: ${healthQuery.data.status} (${Object.entries(
                      healthQuery.data.checks
                    )
                      .map(([k, v]) => `${k}=${v}`)
                      .join(", ")})`
                  : "Checking backend readiness..."
              }
            >
              {healthQuery.data?.ok ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-medium text-slate-700">API Ready</span>
                </>
              ) : (
                <>
                  <Activity
                    className={cn(
                      "h-3.5 w-3.5",
                      healthQuery.isError ? "text-rose-500" : "text-amber-500"
                    )}
                  />
                  <span className="font-medium text-slate-600">
                    {healthQuery.isError ? "API Offline" : "Degraded"}
                  </span>
                </>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              disabled={logoutMutation.isPending}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
