"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function PublishingPage() {
  return (
    <PhasePreviewPage
      title="Publishing & Distribution"
      phase={5}
      description="Schedule approved videos to authorized channel targets, inspect delivery status, and retry failed jobs."
      requiredPermissions={[PERMISSIONS.PUBLISHING_READ]}
      plannedEndpoints={[
        "GET /api/v1/channels/{id}/targets",
        "POST /api/v1/channels/{id}/targets",
        "POST /api/v1/content-items/{id}/publish",
        "GET /api/v1/publishing-jobs",
        "POST /api/v1/publishing-jobs/{id}/retry",
      ]}
      deliverables={[
        "Authorized channel publishing targets (YouTube OAuth, Webhook, Export Bundle)",
        "Scheduled publishing queue with idempotency lock and backoff retries",
        "Published post URLs and ready-to-upload export bundle downloads",
      ]}
    />
  );
}
