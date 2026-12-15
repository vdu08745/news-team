"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiRequest } from "@/lib/api-client";
import type {
  ChannelCreate,
  ChannelRead,
  ChannelUpdate,
  PaginatedResponse,
  ProjectCreate,
  ProjectMemberAssign,
  ProjectMemberRead,
  ProjectRead,
  ProjectUpdate,
} from "@/types/api";

export const projectKeys = {
  all: ["projects"] as const,
  list: (page: number, pageSize: number) =>
    ["projects", "list", page, pageSize] as const,
  detail: (projectId: string) => ["projects", "detail", projectId] as const,
  members: (projectId: string) => ["projects", "members", projectId] as const,
  channels: (projectId: string) => ["projects", "channels", projectId] as const,
};

export function useProjectsList(page = 1, pageSize = 25) {
  return useQuery({
    queryKey: projectKeys.list(page, pageSize),
    queryFn: () =>
      apiRequest<PaginatedResponse<ProjectRead>>("/projects", {
        query: { page, page_size: pageSize },
        skipProjectHeader: true,
      }),
  });
}

export function useProjectMembers(projectId: string | null) {
  return useQuery({
    queryKey: projectKeys.members(projectId ?? "none"),
    queryFn: () =>
      apiRequest<ProjectMemberRead[]>(`/projects/${projectId}/members`),
    enabled: Boolean(projectId),
  });
}

export function useProjectChannels(projectId: string | null) {
  return useQuery({
    queryKey: projectKeys.channels(projectId ?? "none"),
    queryFn: () =>
      apiRequest<ChannelRead[]>(`/projects/${projectId}/channels`),
    enabled: Boolean(projectId),
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ProjectCreate) =>
      apiRequest<ProjectRead>("/projects", {
        method: "POST",
        body: payload,
        skipProjectHeader: true,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

export function useUpdateProject(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ProjectUpdate) =>
      apiRequest<ProjectRead>(`/projects/${projectId}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKeys.all });
    },
  });
}

export function useAssignProjectMember(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ProjectMemberAssign) =>
      apiRequest<ProjectMemberRead>(`/projects/${projectId}/members`, {
        method: "POST",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: projectKeys.members(projectId),
      });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

export function useRemoveProjectMember(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      apiRequest<void>(`/projects/${projectId}/members/${memberId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: projectKeys.members(projectId),
      });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });
}

export function useCreateChannel(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ChannelCreate) =>
      apiRequest<ChannelRead>(`/projects/${projectId}/channels`, {
        method: "POST",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: projectKeys.channels(projectId),
      });
    },
  });
}

export function useUpdateChannel(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      channelId,
      payload,
    }: {
      channelId: string;
      payload: ChannelUpdate;
    }) =>
      apiRequest<ChannelRead>(`/channels/${channelId}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: projectKeys.channels(projectId),
      });
    },
  });
}
