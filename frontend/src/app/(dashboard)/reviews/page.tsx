"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ReviewsPage() {
  return (
    <PhasePreviewPage
      title="Review Center"
      phase={3}
      description="Multi-stage editorial approval queue across Research, Script, Voice, Video, and Final Publishing gates."
      requiredPermissions={[PERMISSIONS.REVIEWS_READ]}
      plannedEndpoints={[
        "GET /api/v1/reviews/queue",
        "POST /api/v1/content-items/{id}/reviews",
        "POST /api/v1/reviews/{id}/decide",
        "GET /api/v1/content-items/{id}/comments",
        "POST /api/v1/content-items/{id}/comments",
      ]}
      deliverables={[
        "Filterable queue across RESEARCH_REVIEW, SCRIPT_REVIEW, VOICE_REVIEW, VIDEO_REVIEW, and FINAL_APPROVAL",
        "Threaded comments anchored to scenes or media timestamps",
        "Immutable decision audit (APPROVED, REVISION_REQUESTED, REJECTED)",
      ]}
    />
  );
}
