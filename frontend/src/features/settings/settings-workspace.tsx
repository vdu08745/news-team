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
import { Select } from "@/components/ui/select";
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
        title="Settings access restricted"
        description="Your current role does not include permissions for Users, RBAC Roles, or Audit Logs."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Settings &amp; Governance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage user accounts, inspect RBAC permission matrices, and review
            security audit trails.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
          {canReadUsers ? (
            <button
              type="button"
              onClick={() => setActiveTab("users")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                activeTab === "users"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Users
            </button>
          ) : null}
          {canReadRoles ? (
            <button
              type="button"
              onClick={() => setActiveTab("roles")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                activeTab === "roles"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Roles &amp; RBAC
            </button>
          ) : null}
          {canReadAudit ? (
            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                activeTab === "audit"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Audit Logs
            </button>
          ) : null}
        </div>
      </div>

      {activeTab === "users" && canReadUsers ? <UsersPanel /> : null}
      {activeTab === "roles" && canReadRoles ? <RolesPanel /> : null}
      {activeTab === "audit" && canReadAudit ? <AuditLogsPanel /> : null}
    </div>
  );
}

function UsersPanel() {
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
          <CardTitle>User Accounts</CardTitle>
          <CardDescription>
            Global user directory. Project-specific roles are assigned per
            project.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              aria-label="Search users"
              placeholder="Search name or email..."
              className="h-8 w-52 pl-8 text-xs"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <Select
            aria-label="Filter users by status"
            className="h-8 w-32 text-xs"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>

          {canWriteUsers ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New User
            </Button>
          ) : null}
        </div>
      </CardHeader>

      {usersQuery.error ? (
        <CardContent>
          <ErrorBanner error={usersQuery.error} title="Failed to load users" />
        </CardContent>
      ) : null}

      {usersQuery.isLoading ? (
        <TableSkeleton rows={5} />
      ) : users.length === 0 ? (
        <CardContent>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No users match your filters"
            description="Try clearing your search query or create a new user account."
          />
        </CardContent>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Privilege</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last Login</th>
                  {canWriteUsers ? (
                    <th className="px-5 py-3 text-right font-medium">
                      Actions
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">
                        {user.full_name}
                      </p>
                      <p className="text-xs text-slate-500">{user.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      {user.is_superuser ? (
                        <Badge variant="purple">Superuser</Badge>
                      ) : (
                        <Badge variant="neutral">Standard</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <ActiveBadge active={user.is_active} />
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(user.last_login_at)}
                    </td>
                    {canWriteUsers ? (
                      <td className="px-5 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingUser(user)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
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
  const rolesQuery = useRolesList();
  const roles = rolesQuery.data ?? [];

  return (
    <div className="space-y-4">
      {rolesQuery.error ? (
        <ErrorBanner error={rolesQuery.error} title="Failed to load roles" />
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
                  <span className="text-xs text-slate-500">
                    {role.permissions.length} permissions
                  </span>
                </div>
                <CardDescription className="pt-1">
                  {role.description ?? "System role"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1.5">
                  {role.permissions.map((perm) => (
                    <span
                      key={perm.id}
                      title={perm.description ?? perm.code}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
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
          <CardTitle>Audit Logs</CardTitle>
          <CardDescription>
            Immutable trail of authentication, RBAC, and project actions.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label="Filter by action"
            placeholder="Filter action (e.g. user.login)"
            className="h-8 w-52 text-xs"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          />
          {activeProjectId ? (
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={scopeToProject}
                onChange={(e) => {
                  setScopeToProject(e.target.checked);
                  setPage(1);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              Current project only
            </label>
          ) : null}
        </div>
      </CardHeader>

      {logsQuery.error ? (
        <CardContent>
          <ErrorBanner
            error={logsQuery.error}
            title="Failed to load audit logs"
          />
        </CardContent>
      ) : null}

      {logsQuery.isLoading ? (
        <TableSkeleton rows={6} />
      ) : logs.length === 0 ? (
        <CardContent>
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title="No audit events found"
            description="No audit entries match the selected filters."
          />
        </CardContent>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Resource</th>
                  <th className="px-4 py-3 font-medium">IP / Request ID</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDateTime(entry.created_at)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {entry.action}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <span className="font-medium">{entry.resource_type}</span>
                      {entry.resource_id ? (
                        <p className="font-mono text-[11px] text-slate-500">
                          {entry.resource_id.slice(0, 8)}...
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      <div>{entry.ip_address ?? "—"}</div>
                      {entry.request_id ? <div>{entry.request_id}</div> : null}
                    </td>
                    <td className="max-w-xs px-4 py-3 font-mono text-[11px] text-slate-600">
                      {Object.keys(entry.details).length > 0
                        ? JSON.stringify(entry.details)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
      title={isEditing ? `Edit ${user?.full_name}` : "Create User Account"}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {activeError ? (
          <ErrorBanner error={activeError} title="User save failed" />
        ) : null}

        {!isEditing ? (
          <div className="space-y-1.5">
            <Label htmlFor="user-email">Email</Label>
            <Input
              id="user-email"
              type="email"
              required
              placeholder="editor@newsroom.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="user-fullname">Full Name</Label>
          <Input
            id="user-fullname"
            required
            placeholder="Alex Rivera"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="user-password">
            {isEditing ? "New Password (optional)" : "Password"}
          </Label>
          <Input
            id="user-password"
            type="password"
            required={!isEditing}
            minLength={8}
            placeholder={isEditing ? "Leave blank to keep current" : "Min 8 chars"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Account active
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isSuperuser}
              onChange={(e) => setIsSuperuser(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Global Superuser (full platform ADMIN privileges)
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending
              ? "Saving..."
              : isEditing
                ? "Save Changes"
                : "Create User"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
