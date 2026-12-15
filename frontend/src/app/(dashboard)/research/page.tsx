"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function ResearchPage() {
  return (
    <PhasePreviewPage
      title="Research & Fact-Checking"
      phase={3}
      description="Verify clustered events, track conflicting claims, author cited research notes, and promote items to channels."
      requiredPermissions={[PERMISSIONS.RESEARCH_READ]}
      plannedEndpoints={[
        "PATCH /api/v1/events/{id}/verification",
        "GET /api/v1/events/{id}/notes",
        "POST /api/v1/events/{id}/notes",
        "POST /api/v1/events/{id}/select",
      ]}
      deliverables={[
        "Evidence matrix linking articles and social posts with canonical citations",
        "Claim conflict tracker clearly separating AI-assisted vs human-verified notes",
        "Promote verified events into channel-scoped content items",
      ]}
    />
  );
}
