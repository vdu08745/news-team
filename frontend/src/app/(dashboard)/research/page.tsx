"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ResearchPage() {
  return (
    <PhasePreviewPage
      page="research"
      phase={3}
      requiredPermissions={[PERMISSIONS.RESEARCH_READ]}
      plannedEndpoints={[
        "PATCH /api/v1/events/{id}/verification",
        "GET /api/v1/events/{id}/notes",
        "POST /api/v1/events/{id}/notes",
        "POST /api/v1/events/{id}/select",
      ]}
    />
  );
}
