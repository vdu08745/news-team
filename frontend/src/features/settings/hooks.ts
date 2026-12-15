"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiRequest, BACKEND_ORIGIN } from "@/lib/api-client";
import type {
  AuditLogRead,
  HealthStatus,
  PaginatedResponse,
  RoleRead,
  UserCreate,
  UserRead,
  UserUpdate,
} from "@/types/api";

export const settingsKeys = {
  users: (params: { search?: string; is_active?: boolean; page: number }) =>
    ["settings", "users", params] as const,
  roles: ["settings", "roles"] as const,
  auditLogs: (params: {
    project_id?: string;
    action?: string;
    page: number;
  }) => ["settings", "audit-logs", params] as const,
  healthReady: ["system", "health-ready"] as const,
};

export function useUsersList(params: {
  search?: string;
  is_active?: boolean;
  page?: number;
  pageSize?: number;
  enabled?: boolean;
}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;

  return useQuery({
    queryKey: settingsKeys.users({
      search: params.search,
      is_active: params.is_active,
      page,
    }),
    queryFn: () =>
      apiRequest<PaginatedResponse<UserRead>>("/users", {
        query: {
          search: params.search,
          is_active: params.is_active,
          page,
          page_size: pageSize,
        },
        skipProjectHeader: true,
      }),
    enabled: params.enabled ?? true,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UserCreate) =>
      apiRequest<UserRead>("/users", {
        method: "POST",
        body: payload,
        skipProjectHeader: true,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "users"] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: UserUpdate;
    }) =>
      apiRequest<UserRead>(`/users/${userId}`, {
        method: "PATCH",
        body: payload,
        skipProjectHeader: true,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "users"] });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

export function useRolesList(enabled = true) {
  return useQuery({
    queryKey: settingsKeys.roles,
    queryFn: () =>
      apiRequest<RoleRead[]>("/roles", { skipProjectHeader: true }),
    enabled,
  });
}

export function useAuditLogsList(params: {
  project_id?: string;
  action?: string;
  page?: number;
  pageSize?: number;
  enabled?: boolean;
}) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;

  return useQuery({
    queryKey: settingsKeys.auditLogs({
      project_id: params.project_id,
      action: params.action,
      page,
    }),
    queryFn: () =>
      apiRequest<PaginatedResponse<AuditLogRead>>("/audit-logs", {
        query: {
          project_id: params.project_id,
          action: params.action,
          page,
          page_size: pageSize,
        },
        skipProjectHeader: true,
      }),
    enabled: params.enabled ?? true,
  });
}

export function useBackendHealth() {
  return useQuery({
    queryKey: settingsKeys.healthReady,
    queryFn: async () => {
      const response = await fetch(`${BACKEND_ORIGIN}/health/ready`);
      const data = (await response.json()) as HealthStatus;
      return {
        ok: response.ok,
        status: data.status,
        checks: data.checks ?? {},
      };
    },
    refetchInterval: 60_000,
    retry: false,
  });
}
