import { useAuthStore } from "@/stores/auth-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import type { ApiErrorEnvelope, TokenResponse } from "@/types/api";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1"
).replace(/\/+$/, "");

export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly requestId?: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      details?: Record<string, unknown>;
      requestId?: string | null;
    }
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code ?? "API_ERROR";
    this.details = options.details ?? {};
    this.requestId = options.requestId;
  }
}

export function normalizeApiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "An unexpected error occurred.";
}

let inflightRefresh: Promise<TokenResponse | null> | null = null;

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let payload: Partial<ApiErrorEnvelope> & { detail?: unknown } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return new ApiError(response.statusText || "Request failed", {
      status: response.status,
      code: `HTTP_${response.status}`,
    });
  }

  if (payload.error) {
    return new ApiError(payload.error.message || "Request failed", {
      status: response.status,
      code: payload.error.code || `HTTP_${response.status}`,
      details: payload.error.details ?? {},
      requestId: payload.error.request_id,
    });
  }

  const fallbackMsg =
    typeof payload.detail === "string"
      ? payload.detail
      : response.statusText || "Request failed";

  return new ApiError(fallbackMsg, {
    status: response.status,
    code: `HTTP_${response.status}`,
  });
}

async function performTokenRefresh(): Promise<TokenResponse | null> {
  const { refreshToken, setTokens, clearTokens } = useAuthStore.getState();
  if (!refreshToken) {
    clearTokens();
    return null;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!res.ok) {
      clearTokens();
      return null;
    }

    const data = (await res.json()) as TokenResponse;
    setTokens(data.access_token, data.refresh_token);
    return data;
  } catch {
    return null;
  }
}

export async function refreshSessionTokens(): Promise<TokenResponse | null> {
  if (!inflightRefresh) {
    inflightRefresh = performTokenRefresh().finally(() => {
      inflightRefresh = null;
    });
  }
  return inflightRefresh;
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  skipAuth?: boolean;
  skipProjectHeader?: boolean;
  baseUrl?: string;
}

function buildUrl(
  path: string,
  query?: RequestOptions["query"],
  baseUrl: string = API_BASE_URL
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    body,
    query,
    skipAuth = false,
    skipProjectHeader = false,
    baseUrl = API_BASE_URL,
    headers: customHeaders,
    ...fetchOptions
  } = options;

  const execute = async (overrideAccessToken?: string): Promise<Response> => {
    const headers = new Headers(customHeaders);
    if (body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (!skipAuth) {
      const token = overrideAccessToken ?? useAuthStore.getState().accessToken;
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    if (!skipProjectHeader) {
      const activeProjectId = useWorkspaceStore.getState().activeProjectId;
      if (activeProjectId && !headers.has("X-Project-Id")) {
        headers.set("X-Project-Id", activeProjectId);
      }
    }

    return fetch(buildUrl(path, query, baseUrl), {
      ...fetchOptions,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  let response = await execute();

  if (
    response.status === 401 &&
    !skipAuth &&
    path !== "/auth/login" &&
    path !== "/auth/refresh"
  ) {
    const refreshed = await refreshSessionTokens();
    if (refreshed?.access_token) {
      response = await execute(refreshed.access_token);
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
