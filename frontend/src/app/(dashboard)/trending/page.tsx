"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function TrendingPage() {
  return (
    <PhasePreviewPage
      title="Trending Events"
      phase={2}
      description="Semantic event clusters ranked by composite trend score with explicit verification status separation."
      requiredPermissions={[PERMISSIONS.EVENTS_READ]}
      plannedEndpoints={[
        "GET /api/v1/events",
        "GET /api/v1/events/{id}",
        "GET /api/v1/events/{id}/timeline",
        "POST /api/v1/events/recluster",
      ]}
      deliverables={[
        "pgvector semantic clustering across articles and social posts",
        "Composite trend score evolution timeline and cross-source diversity metrics",
        "Factuality badges (UNVERIFIED, CORROBORATED, CONFIRMED, DISPUTED)",
      ]}
    />
  );
}
