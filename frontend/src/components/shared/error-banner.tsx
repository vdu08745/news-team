"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApiError, normalizeApiErrorMessage } from "@/lib/api-client";

export function ErrorBanner({
  error,
  title,
}: {
  error: unknown;
  title?: string;
}) {
  const t = useTranslations();
  if (!error) {
    return null;
  }

  const message = normalizeApiErrorMessage(error);
  const apiError = error instanceof ApiError ? error : null;

  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle className="flex flex-wrap items-center gap-2">
        {title ?? t("common.errors.actionFailed")}
        {apiError?.code ? (
          <code className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-[11px] font-normal">
            {apiError.code}
          </code>
        ) : null}
      </AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        {apiError?.requestId ? (
          <p className="font-mono text-[11px] opacity-70">{t("common.errors.requestId", { id: apiError.requestId })}</p>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
