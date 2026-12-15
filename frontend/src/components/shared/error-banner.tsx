import { AlertTriangle } from "lucide-react";

import { ApiError, normalizeApiErrorMessage } from "@/lib/api-client";

export function ErrorBanner({
  error,
  title = "Action could not be completed",
}: {
  error: unknown;
  title?: string;
}) {
  if (!error) {
    return null;
  }

  const message = normalizeApiErrorMessage(error);
  const apiError = error instanceof ApiError ? error : null;

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{title}</span>
          {apiError?.code ? (
            <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] text-rose-800">
              {apiError.code}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-rose-800">{message}</p>
        {apiError?.requestId ? (
          <p className="font-mono text-[11px] text-rose-600">
            Request ID: {apiError.requestId}
          </p>
        ) : null}
      </div>
    </div>
  );
}
