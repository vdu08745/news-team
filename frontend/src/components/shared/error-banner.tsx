import { CircleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle className="flex flex-wrap items-center gap-2">
        {title}
        {apiError?.code ? (
          <code className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-[11px] font-normal">
            {apiError.code}
          </code>
        ) : null}
      </AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {apiError?.requestId ? (
          <p className="font-mono text-[11px] opacity-70">Request ID: {apiError.requestId}</p>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
