"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ScriptsPage() {
  return (
    <PhasePreviewPage
      page="scripts"
      phase={3}
      requiredPermissions={[PERMISSIONS.SCRIPTS_READ]}
      plannedEndpoints={[
        "GET /api/v1/content-items/{id}/scripts",
        "POST /api/v1/content-items/{id}/scripts",
        "POST /api/v1/scripts/{id}/generate",
        "PATCH /api/v1/scripts/{id}",
        "GET /api/v1/scripts/{id}/versions",
        "POST /api/v1/scripts/{id}/restore/{version_id}",
      ]}
    />
  );
}
