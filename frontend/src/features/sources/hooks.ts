"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiRequest } from "@/lib/api-client";
import type {
  CollectionRunRead,
  NewsSourceCreate,
  NewsSourceRead,
  NewsSourceUpdate,
  PaginatedResponse,
  SourceDiscoverResponse,
  SourcePollResponse,
} from "@/types/api";

export const sourceKeys = {
  all: ["sources"] as const,
  list: (params: Record<string, unknown>) => ["sources", "list", params] as const,
  runs: (sourceId: string, page: number) =>
    ["sources", "runs", sourceId, page] as const,
};

export function useSourcesList(params: {
  projectId?: string | null;
  search?: string;
  sourceType?: string;
  platform?: string;
  accessStatus?: string;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: sourceKeys.list(params),
    queryFn: () =>
      apiRequest<PaginatedResponse<NewsSourceRead>>("/sources", {
        query: {
          project_id: params.projectId || undefined,
          search: params.search || undefined,
          source_type: params.sourceType || undefined,
          platform: params.platform || undefined,
          access_status: params.accessStatus || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      }),
  });
}

export function useSourceRuns(sourceId: string | null, page = 1) {
  return useQuery({
    queryKey: sourceKeys.runs(sourceId ?? "none", page),
    queryFn: () =>
      apiRequest<PaginatedResponse<CollectionRunRead>>(
        `/sources/${sourceId}/runs`,
        {
          query: { page, page_size: 10 },
        }
      ),
    enabled: Boolean(sourceId),
  });
}

export function useDiscoverSource() {
  return useMutation({
    mutationFn: (url: string) =>
      apiRequest<SourceDiscoverResponse>("/sources/discover", {
        method: "POST",
        body: { url },
      }),
  });
}

export function useCreateSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: NewsSourceCreate) =>
      apiRequest<NewsSourceRead>("/sources", {
        method: "POST",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sourceKeys.all });
    },
  });
}

export function useUpdateSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sourceId,
      payload,
    }: {
      sourceId: string;
      payload: NewsSourceUpdate;
    }) =>
      apiRequest<NewsSourceRead>(`/sources/${sourceId}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sourceKeys.all });
    },
  });
}

export function useDeleteSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) =>
      apiRequest<void>(`/sources/${sourceId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sourceKeys.all });
    },
  });
}

export function usePollSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sourceId,
      mode = "sync",
    }: {
      sourceId: string;
      mode?: "async" | "sync";
    }) =>
      apiRequest<SourcePollResponse>(`/sources/${sourceId}/poll`, {
        method: "POST",
        query: { mode },
      }),
    onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({ queryKey: sourceKeys.all });
      await queryClient.invalidateQueries({
        queryKey: ["sources", "runs", vars.sourceId],
      });
      await queryClient.invalidateQueries({ queryKey: ["news"] });
      await queryClient.invalidateQueries({ queryKey: ["trends"] });
    },
  });
}
