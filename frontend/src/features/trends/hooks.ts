"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiRequest } from "@/lib/api-client";
import type {
  EventDetailRead,
  EventRead,
  PaginatedResponse,
  ReclusterResponse,
} from "@/types/api";

export const trendKeys = {
  all: ["trends"] as const,
  list: (params: Record<string, unknown>) => ["trends", "list", params] as const,
  detail: (eventId: string) => ["trends", "detail", eventId] as const,
};

export function useEventsList(params: {
  projectId?: string | null;
  verificationStatus?: string;
  category?: string;
  search?: string;
  sort?: "trend_score" | "latest_updated_at";
  page?: number;
  pageSize?: number;
}) {
  return useQuery({
    queryKey: trendKeys.list(params),
    queryFn: () =>
      apiRequest<PaginatedResponse<EventRead>>("/events", {
        query: {
          project_id: params.projectId || undefined,
          verification_status: params.verificationStatus || undefined,
          category: params.category || undefined,
          search: params.search || undefined,
          sort: params.sort ?? "trend_score",
          page: params.page ?? 1,
          page_size: params.pageSize ?? 20,
        },
      }),
  });
}

export function useEventDetail(eventId: string | null) {
  return useQuery({
    queryKey: trendKeys.detail(eventId ?? "none"),
    queryFn: () => apiRequest<EventDetailRead>(`/events/${eventId}`),
    enabled: Boolean(eventId),
  });
}

export function useReclusterEvents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<ReclusterResponse>("/events/recluster", {
        method: "POST",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: trendKeys.all });
    },
  });
}
