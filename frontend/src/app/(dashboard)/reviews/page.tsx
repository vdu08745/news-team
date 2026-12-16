"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ReviewsPage() {
  return (
    <PhasePreviewPage
      page="reviews"
      phase={3}
      requiredPermissions={[PERMISSIONS.REVIEWS_READ]}
      plannedEndpoints={[
        "GET /api/v1/reviews/queue",
        "POST /api/v1/content-items/{id}/reviews",
        "POST /api/v1/reviews/{id}/decide",
        "GET /api/v1/content-items/{id}/comments",
        "POST /api/v1/content-items/{id}/comments",
      ]}
    />
  );
}
