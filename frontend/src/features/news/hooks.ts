"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiRequest } from "@/lib/api-client";
import type {
  ArticleRead,
  PaginatedResponse,
  SocialPostImportRequest,
  SocialPostImportResponse,
  SocialPostRead,
} from "@/types/api";

export const newsKeys = {
  all: ["news"] as const,
  articles: (params: Record<string, unknown>) =>
    ["news", "articles", params] as const,
  socialPosts: (params: Record<string, unknown>) =>
    ["news", "socialPosts", params] as const,
};

export function useArticlesList(params: {
  projectId?: string | null;
  sourceId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: newsKeys.articles(params),
    queryFn: () =>
      apiRequest<PaginatedResponse<ArticleRead>>("/articles", {
        query: {
          project_id: params.projectId || undefined,
          source_id: params.sourceId || undefined,
          search: params.search || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      }),
  });
}

export function useSocialPostsList(params: {
  projectId?: string | null;
  sourceId?: string;
  platform?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: newsKeys.socialPosts(params),
    queryFn: () =>
      apiRequest<PaginatedResponse<SocialPostRead>>("/social-posts", {
        query: {
          project_id: params.projectId || undefined,
          source_id: params.sourceId || undefined,
          platform: params.platform || undefined,
          search: params.search || undefined,
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      }),
  });
}

export function useImportSocialPosts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SocialPostImportRequest) =>
      apiRequest<SocialPostImportResponse>("/social-posts/import", {
        method: "POST",
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: newsKeys.all });
      await queryClient.invalidateQueries({ queryKey: ["trends"] });
    },
  });
}
