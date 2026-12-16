"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  ClipboardCheck,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mic,
  Newspaper,
  Radio,
  SearchCheck,
  Send,
  Settings,
  TrendingUp,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { PreferencesToolbar } from "@/components/shared/preferences-menu";
import { RoleBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBackendHealth } from "@/features/settings/hooks";
import {
  useActiveProject,
  useAuthHydration,
  useCurrentUser,
  useLogout,
  usePermissions,
} from "@/hooks/use-auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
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

const SECTIONS: NavItem["section"][] = ["Overview", "Intelligence", "Production", "Operations"];

function isActivePath(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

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
  const { t } = useI18n();
  const navLabel = (item: NavItem) => t(`nav.items.${item.id}.label` as MessageKey);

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

  if (!hydrated || !accessToken || userQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="size-6 animate-spin" />
          <span>{t("nav.shell.loadingWorkspace")}</span>
        </div>
      </div>
    );
  }

  const user = userQuery.data;
  if (!user) {
    return null;
  }

  const activeProjectRoles = user.projects.find((p) => p.project_id === activeProjectId)?.roles;
  const displayedRoles = user.is_superuser
    ? ["ADMIN"]
    : activeProjectRoles?.length
      ? activeProjectRoles
      : user.global_roles;

  const visibleItems = NAV_ITEMS.filter((item) => canAny(item.requiredPermissions));
  const currentItem = visibleItems.find((item) => isActivePath(pathname, item.href));
  const activeProject = projects.find((p) => p.id === activeProjectId);

  const handleSignOut = async () => {
    await logoutMutation.mutateAsync();
    router.replace("/login");
  };

  return (
    <SidebarProvider
      open={!sidebarCollapsed}
      onOpenChange={(open) => {
        if (open === sidebarCollapsed) {
          toggleSidebar();
        }
      }}
    >
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  >
                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                      <Newspaper className="size-4" />
                    </div>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">{t("common.appName")}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {activeProject?.name ?? t("nav.shell.noProjectSelected")}
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
                  align="start"
                  side="bottom"
                  sideOffset={4}
                >
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    {t("nav.shell.projects")}
                  </DropdownMenuLabel>
                  {projects.length === 0 ? (
                    <DropdownMenuItem disabled>{t("nav.shell.noProjects")}</DropdownMenuItem>
                  ) : (
                    projects.map((proj) => (
                      <DropdownMenuItem
                        key={proj.id}
                        onSelect={() => setActiveProjectId(proj.id)}
                        className="gap-2"
                      >
                        <div className="flex size-6 items-center justify-center rounded-md border text-[10px] font-semibold">
                          {initials(proj.name)}
                        </div>
                        <span className="flex-1 truncate">{proj.name}</span>
                        {proj.id === activeProjectId ? <Check className="size-4" /> : null}
                      </DropdownMenuItem>
                    ))
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/projects" className="gap-2">
                      <FolderKanban className="size-4" />
                      {t("nav.shell.manageProjects")}
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          {SECTIONS.map((section) => {
            const sectionItems = visibleItems.filter((item) => item.section === section);
            if (sectionItems.length === 0) {
              return null;
            }
            return (
              <SidebarGroup key={section}>
                <SidebarGroupLabel>{t(`nav.sections.${section}`)}</SidebarGroupLabel>
                <SidebarMenu>
                  {sectionItems.map((item) => {
                    const Icon = ICON_MAP[item.href] ?? LayoutDashboard;
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActivePath(pathname, item.href)}
                          tooltip={navLabel(item)}
                        >
                          <Link href={item.href}>
                            <Icon />
                            <span>{navLabel(item)}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.phase > 2 ? (
                          <SidebarMenuBadge className="text-[10px] text-muted-foreground">
                            {t("nav.shell.soon")}
                          </SidebarMenuBadge>
                        ) : null}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroup>
            );
          })}
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  >
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg text-xs">
                        {initials(user.full_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{user.full_name}</span>
                      <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
                  side="top"
                  align="end"
                  sideOffset={4}
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="grid text-sm leading-tight">
                      <span className="truncate font-medium">{user.full_name}</span>
                      <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {displayedRoles.map((role) => (
                        <RoleBadge key={role} role={role} />
                      ))}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/settings">
                      <Settings />
                      {t("nav.shell.settings")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={handleSignOut}
                    disabled={logoutMutation.isPending}
                    variant="destructive"
                  >
                    <LogOut />
                    {t("nav.shell.signOut")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-medium">{currentItem ? navLabel(currentItem) : t("common.appName")}</h1>
          </div>
          <BackendStatus health={healthQuery.data} isError={healthQuery.isError} />
          <Separator orientation="vertical" className="mx-1 hidden data-[orientation=vertical]:h-4 sm:block" />
          <PreferencesToolbar />
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function BackendStatus({
  health,
  isError,
}: {
  health?: { ok: boolean; status: string; checks: Record<string, string> };
  isError: boolean;
}) {
  const { t } = useI18n();
  const label = health?.ok
    ? t("nav.shell.apiReady")
    : isError
      ? t("nav.shell.apiOffline")
      : t("nav.shell.apiDegraded");
  const detail = health
    ? `API: ${health.status} (${Object.entries(health.checks)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ")})`
    : t("nav.shell.checkingBackend");

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant={health?.ok ? "success" : isError ? "danger" : "warning"}
          className="hidden cursor-default sm:inline-flex"
        >
          {health?.ok ? (
            <CheckCircle2 />
          ) : (
            <Activity className={cn(!isError && "animate-pulse")} />
          )}
          {label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}
