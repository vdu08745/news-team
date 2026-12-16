"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function VideosPage() {
  return (
    <PhasePreviewPage
      page="videos"
      phase={4}
      requiredPermissions={[PERMISSIONS.VIDEOS_READ]}
      plannedEndpoints={[
        "GET /api/v1/video-templates",
        "GET /api/v1/content-items/{id}/video-project",
        "PATCH /api/v1/video-projects/{id}",
        "POST /api/v1/video-projects/{id}/render",
        "GET /api/v1/render-jobs/{id}",
        "POST /api/v1/media-assets/upload-url",
      ]}
    />
  );
}
