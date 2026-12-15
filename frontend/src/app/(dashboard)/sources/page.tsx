"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function SourcesPage() {
  return (
    <PhasePreviewPage
      title="Sources & Ingestion"
      phase={2}
      description="Configure RSS feeds, permitted website APIs, and social sources with SSRF-safe polling and run logs."
      requiredPermissions={[PERMISSIONS.SOURCES_READ]}
      plannedEndpoints={[
        "GET /api/v1/sources",
        "POST /api/v1/sources",
        "PATCH /api/v1/sources/{id}",
        "POST /api/v1/sources/{id}/poll",
        "GET /api/v1/sources/{id}/runs",
      ]}
      deliverables={[
        "Source CRUD with reliability scores and polling interval configuration",
        "Manual poll triggers and Celery Beat schedule visibility",
        "Collection run history with fetched, created, and deduplicated counts",
      ]}
    />
  );
}
