"use client";

import {
  Edit3,
  History,
  Plus,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import { ActiveBadge, RoleBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useAuditLogsList,
  useCreateUser,
  useRolesList,
  useUpdateUser,
  useUsersList,
} from "@/features/settings/hooks";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";

import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import type { UserRead } from "@/types/api";

type SettingsTab = "users" | "roles" | "audit";

export function SettingsWorkspace() {
  const t = useTranslations();
  const { can } = usePermissions();
  const canReadUsers = can(PERMISSIONS.USERS_READ);
  const canReadRoles = can(PERMISSIONS.ROLES_READ);
  const canReadAudit = can(PERMISSIONS.AUDIT_READ);

  const defaultTab: SettingsTab = canReadUsers
    ? "users"
    : canReadRoles
      ? "roles"
      : "audit";
  const [activeTab, setActiveTab] = useState<SettingsTab>(defaultTab);

  if (!canReadUsers && !canReadRoles && !canReadAudit) {
    return (
      <EmptyState
        icon={<Shield className="h-5 w-5" />}
        title={t("settings.restricted.title")}
        description={t("settings.restricted.description")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("settings.title")}
          </h1>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as SettingsTab)}
        className="gap-4"
      >
        <TabsList>
          {canReadUsers ? (
            <TabsTrigger value="users">
              <Users />
              {t("settings.tabs.users")}
            </TabsTrigger>
          ) : null}
          {canReadRoles ? (
            <TabsTrigger value="roles">
              <Shield />
              {t("settings.tabs.roles")}
            </TabsTrigger>
          ) : null}
          {canReadAudit ? (
            <TabsTrigger value="audit">
              <History />
              {t("settings.tabs.audit")}
            </TabsTrigger>
          ) : null}
        </TabsList>
        {canReadUsers ? (
          <TabsContent value="users">
            <UsersPanel />
          </TabsContent>
        ) : null}
        {canReadRoles ? (
          <TabsContent value="roles">
            <RolesPanel />
          </TabsContent>
        ) : null}
        {canReadAudit ? (
          <TabsContent value="audit">
            <AuditLogsPanel />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

function UsersPanel() {
  const t = useTranslations();
  const { can } = usePermissions();
  const canWriteUsers = can(PERMISSIONS.USERS_WRITE);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRead | null>(null);

  const isActiveParam =
    statusFilter === "active"
      ? true
      : statusFilter === "inactive"
        ? false
        : undefined;

  const usersQuery = useUsersList({
    search: search.trim() || undefined,
    is_active: isActiveParam,
    page,
    pageSize: 20,
  });

  const users = usersQuery.data?.items ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{t("settings.users.title")}</CardTitle>
          <CardDescription>
            {t("settings.users.description")}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              aria-label={t("settings.users.searchLabel")}
              placeholder={t("settings.users.searchPlaceholder")}
              className="h-8 w-52 pl-8 text-xs"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <NativeSelect
            aria-label={t("settings.users.statusFilterLabel")}
            className="h-8 w-32 text-xs"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t("settings.users.allStatuses")}</option>
            <option value="active">{t("common.labels.active")}</option>
            <option value="inactive">{t("common.labels.inactive")}</option>
          </NativeSelect>

          {canWriteUsers ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              {t("settings.users.newUser")}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      {usersQuery.error ? (
        <CardContent>
          <ErrorBanner error={usersQuery.error} title={t("settings.users.loadFailed")} />
        </CardContent>
      ) : null}

      {usersQuery.isLoading ? (
        <TableSkeleton rows={5} />
      ) : users.length === 0 ? (
        <CardContent>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={t("settings.users.emptyTitle")}
            description={t("settings.users.emptyDescription")}
          />
        </CardContent>
      ) : (
        <>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
                <TableRow>
                  <TableHead className="px-5 py-3 font-medium">{t("settings.users.table.user")}</TableHead>
                  <TableHead className="px-5 py-3 font-medium">{t("settings.users.table.privilege")}</TableHead>
                  <TableHead className="px-5 py-3 font-medium">{t("common.labels.status")}</TableHead>
                  <TableHead className="px-5 py-3 font-medium">{t("settings.users.table.lastLogin")}</TableHead>
                  {canWriteUsers ? (
                    <TableHead className="px-5 py-3 text-right font-medium">
                      {t("common.labels.actions")}
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id} className="hover:bg-muted/50">
                    <TableCell className="whitespace-normal px-5 py-3">
                      <p className="font-medium text-foreground">
                        {user.full_name}
                      </p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </TableCell>
                    <TableCell className="whitespace-normal px-5 py-3">
                      {user.is_superuser ? (
                        <Badge variant="purple">{t("settings.users.superuser")}</Badge>
                      ) : (
                        <Badge variant="neutral">{t("settings.users.standard")}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal px-5 py-3">
                      <ActiveBadge active={user.is_active} />
                    </TableCell>
                    <TableCell className="whitespace-normal px-5 py-3 text-xs text-muted-foreground">
                      {formatDateTime(user.last_login_at)}
                    </TableCell>
                    {canWriteUsers ? (
                      <TableCell className="whitespace-normal px-5 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingUser(user)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {t("common.actions.edit")}
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {usersQuery.data ? (
            <Pagination
              page={usersQuery.data.page}
              pageSize={usersQuery.data.page_size}
              total={usersQuery.data.total}
              hasNext={usersQuery.data.has_next}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}

      <UserFormModal open={createOpen} onClose={() => setCreateOpen(false)} />
      {editingUser ? (
        <UserFormModal
          open
          user={editingUser}
          onClose={() => setEditingUser(null)}
        />
      ) : null}
    </Card>
  );
}

function RolesPanel() {
  const t = useTranslations();
  const rolesQuery = useRolesList();
  const roles = rolesQuery.data ?? [];

  return (
    <div className="space-y-4">
      {rolesQuery.error ? (
        <ErrorBanner error={rolesQuery.error} title={t("settings.roles.loadFailed")} />
      ) : null}

      {rolesQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={5} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {roles.map((role) => (
            <Card key={role.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <RoleBadge role={role.name} />
                  <span className="text-xs text-muted-foreground">
                    {t("settings.roles.permissionCount", { count: role.permissions.length })}
                  </span>
                </div>
                <CardDescription className="pt-1">
                  {role.description ?? t("settings.roles.systemRole")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1.5">
                  {role.permissions.map((perm) => (
                    <span
                      key={perm.id}
                      title={perm.description ?? perm.code}
                      className="rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-foreground/90"
                    >
                      {perm.code}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AuditLogsPanel() {
  const t = useTranslations();
  const { activeProjectId } = useActiveProject();
  const [scopeToProject, setScopeToProject] = useState(false);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);

  const logsQuery = useAuditLogsList({
    project_id: scopeToProject && activeProjectId ? activeProjectId : undefined,
    action: actionFilter.trim() || undefined,
    page,
    pageSize: 25,
  });

  const logs = logsQuery.data?.items ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{t("settings.audit.title")}</CardTitle>
          <CardDescription>
            {t("settings.audit.description")}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label={t("settings.audit.actionFilterLabel")}
            placeholder={t("settings.audit.actionFilterPlaceholder")}
            className="h-8 w-52 text-xs"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          />
          {activeProjectId ? (
            <label className="flex items-center gap-1.5 text-xs text-foreground/90">
              <input
                type="checkbox"
                checked={scopeToProject}
                onChange={(e) => {
                  setScopeToProject(e.target.checked);
                  setPage(1);
                }}
                className="h-3.5 w-3.5 rounded border-border text-primary"
              />
              {t("settings.audit.currentProjectOnly")}
            </label>
          ) : null}
        </div>
      </CardHeader>

      {logsQuery.error ? (
        <CardContent>
          <ErrorBanner
            error={logsQuery.error}
            title={t("settings.audit.loadFailed")}
          />
        </CardContent>
      ) : null}

      {logsQuery.isLoading ? (
        <TableSkeleton rows={6} />
      ) : logs.length === 0 ? (
        <CardContent>
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title={t("settings.audit.emptyTitle")}
            description={t("settings.audit.emptyDescription")}
          />
        </CardContent>
      ) : (
        <>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
                <TableRow>
                  <TableHead className="px-4 py-3 font-medium">{t("settings.audit.table.timestamp")}</TableHead>
                  <TableHead className="px-4 py-3 font-medium">{t("settings.audit.table.action")}</TableHead>
                  <TableHead className="px-4 py-3 font-medium">{t("settings.audit.table.resource")}</TableHead>
                  <TableHead className="px-4 py-3 font-medium">{t("settings.audit.table.ipRequest")}</TableHead>
                  <TableHead className="px-4 py-3 font-medium">{t("settings.audit.table.details")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((entry) => (
                  <TableRow key={entry.id} className="align-top hover:bg-muted/50">
                    <TableCell className="whitespace-normal whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </TableCell>
                    <TableCell className="whitespace-normal px-4 py-3 font-mono font-semibold text-foreground">
                      {entry.action}
                    </TableCell>
                    <TableCell className="whitespace-normal px-4 py-3 text-foreground/90">
                      <span className="font-medium">{entry.resource_type}</span>
                      {entry.resource_id ? (
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {entry.resource_id.slice(0, 8)}...
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-normal px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      <div>{entry.ip_address ?? "—"}</div>
                      {entry.request_id ? <div>{entry.request_id}</div> : null}
                    </TableCell>
                    <TableCell className="whitespace-normal max-w-xs px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      {Object.keys(entry.details).length > 0
                        ? JSON.stringify(entry.details)
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {logsQuery.data ? (
            <Pagination
              page={logsQuery.data.page}
              pageSize={logsQuery.data.page_size}
              total={logsQuery.data.total}
              hasNext={logsQuery.data.has_next}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </Card>
  );
}

function UserFormModal({
  open,
  user,
  onClose,
}: {
  open: boolean;
  user?: UserRead;
  onClose: () => void;
}) {
  const t = useTranslations();
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const isEditing = Boolean(user);

  const [email, setEmail] = useState(user?.email ?? "");
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [password, setPassword] = useState("");
  const [isActive, setIsActive] = useState(user?.is_active ?? true);
  const [isSuperuser, setIsSuperuser] = useState(user?.is_superuser ?? false);

  const activeError = createMutation.error ?? updateMutation.error;
  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      if (user) {
        await updateMutation.mutateAsync({
          userId: user.id,
          payload: {
            full_name: fullName.trim(),
            password: password ? password : null,
            is_active: isActive,
            is_superuser: isSuperuser,
          },
        });
      } else {
        await createMutation.mutateAsync({
          email: email.trim(),
          full_name: fullName.trim(),
          password,
          is_active: isActive,
          is_superuser: isSuperuser,
        });
        setEmail("");
        setFullName("");
        setPassword("");
      }
      onClose();
    } catch {
      // Surfaced by ErrorBanner
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? t("settings.userForm.editTitle", { name: user?.full_name ?? "" })
          : t("settings.userForm.createTitle")
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {activeError ? (
          <ErrorBanner error={activeError} title={t("settings.userForm.saveFailed")} />
        ) : null}

        {!isEditing ? (
          <div className="space-y-1.5">
            <Label htmlFor="user-email">{t("common.labels.email")}</Label>
            <Input
              id="user-email"
              type="email"
              required
              placeholder="editor@newsroom.dev"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="user-fullname">{t("settings.userForm.fullName")}</Label>
          <Input
            id="user-fullname"
            required
            placeholder={t("settings.userForm.fullNamePlaceholder")}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="user-password">
            {isEditing ? t("settings.userForm.newPassword") : t("settings.userForm.password")}
          </Label>
          <Input
            id="user-password"
            type="password"
            required={!isEditing}
            minLength={8}
            placeholder={
              isEditing
                ? t("settings.userForm.newPasswordPlaceholder")
                : t("settings.userForm.passwordPlaceholder")
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <label className="flex items-center gap-2 text-sm text-foreground/90">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary"
            />
            {t("settings.userForm.accountActive")}
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground/90">
            <input
              type="checkbox"
              checked={isSuperuser}
              onChange={(e) => setIsSuperuser(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary"
            />
            {t("settings.userForm.superuser")}
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending
              ? t("common.actions.saving")
              : isEditing
                ? t("common.actions.saveChanges")
                : t("settings.userForm.createSubmit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
