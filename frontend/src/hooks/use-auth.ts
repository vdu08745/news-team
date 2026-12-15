"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { apiRequest } from "@/lib/api-client";
import {
  getEffectivePermissions,
  hasAnyPermission,
  hasPermission,
  type PermissionCode,
} from "@/lib/rbac";
import { useAuthStore } from "@/stores/auth-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import type {
  LoginRequest,
  PaginatedResponse,
  ProjectRead,
  TokenResponse,
  UserMeResponse,
} from "@/types/api";

export const authKeys = {
  me: ["auth", "me"] as const,
};

export function useAuthHydration(): boolean {
  const hydrated = useAuthStore((s) => s.hydrated);
  const hydrate = useAuthStore((s) => s.hydrate);
  const hydrateProject = useWorkspaceStore((s) => s.hydrateProject);

  useEffect(() => {
    hydrate();
    hydrateProject();
  }, [hydrate, hydrateProject]);

  return hydrated;
}

export function useCurrentUser() {
  const hydrated = useAuthHydration();
  const accessToken = useAuthStore((s) => s.accessToken);

  return useQuery({
    queryKey: authKeys.me,
    queryFn: () => apiRequest<UserMeResponse>("/auth/me"),
    enabled: hydrated && Boolean(accessToken),
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  const setTokens = useAuthStore((s) => s.setTokens);

  return useMutation({
    mutationFn: (payload: LoginRequest) =>
      apiRequest<TokenResponse>("/auth/login", {
        method: "POST",
        body: payload,
        skipAuth: true,
        skipProjectHeader: true,
      }),
    onSuccess: async (tokens) => {
      setTokens(tokens.access_token, tokens.refresh_token);
      await queryClient.invalidateQueries({ queryKey: authKeys.me });
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearTokens = useAuthStore((s) => s.clearTokens);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  return useMutation({
    mutationFn: async () => {
      if (refreshToken) {
        try {
          await apiRequest<void>("/auth/logout", {
            method: "POST",
            body: { refresh_token: refreshToken },
          });
        } catch {
          // Clear client session even if server token already expired
        }
      }
    },
    onSettled: () => {
      clearTokens();
      setActiveProjectId(null);
      queryClient.clear();
    },
  });
}

export function useActiveProject() {
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);
  const accessToken = useAuthStore((s) => s.accessToken);

  const projectsQuery = useQuery({
    queryKey: ["projects", "switcher"],
    queryFn: () =>
      apiRequest<PaginatedResponse<ProjectRead>>("/projects", {
        query: { page: 1, page_size: 100 },
        skipProjectHeader: true,
      }),
    enabled: Boolean(accessToken),
  });

  const projects = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items]
  );

  useEffect(() => {
    if (!projectsQuery.isSuccess) {
      return;
    }
    if (projects.length === 0) {
      if (activeProjectId !== null) {
        setActiveProjectId(null);
      }
      return;
    }
    const stillValid = projects.some((p) => p.id === activeProjectId);
    if (!activeProjectId || !stillValid) {
      setActiveProjectId(projects[0].id);
    }
  }, [
    projectsQuery.isSuccess,
    projects,
    activeProjectId,
    setActiveProjectId,
  ]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? null;

  return {
    projects,
    activeProject,
    activeProjectId,
    setActiveProjectId,
    isLoading: projectsQuery.isLoading,
  };
}

export function usePermissions() {
  const { data: user } = useCurrentUser();
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);

  return {
    user,
    activeProjectId,
    permissions: getEffectivePermissions(user, activeProjectId),
    can: (permission: PermissionCode) =>
      hasPermission(user, permission, activeProjectId),
    canAny: (permissions: readonly PermissionCode[]) =>
      hasAnyPermission(user, permissions, activeProjectId),
  };
}
