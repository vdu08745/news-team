"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ScriptsPage() {
  return (
    <PhasePreviewPage
      title="Script Studio"
      phase={3}
      description="Generate structured scene-by-scene AI drafts, edit manually, compare revisions, and submit for Script Review."
      requiredPermissions={[PERMISSIONS.SCRIPTS_READ]}
      plannedEndpoints={[
        "GET /api/v1/content-items/{id}/scripts",
        "POST /api/v1/content-items/{id}/scripts",
        "POST /api/v1/scripts/{id}/generate",
        "PATCH /api/v1/scripts/{id}",
        "GET /api/v1/scripts/{id}/versions",
        "POST /api/v1/scripts/{id}/restore/{version_id}",
      ]}
      deliverables={[
        "Structured script schema (hook, introduction, scenes, evidence citations, CTA)",
        "Immutable script version snapshots with restore and diff history",
        "Evidence grounding linked back to verified research notes",
      ]}
    />
  );
}
