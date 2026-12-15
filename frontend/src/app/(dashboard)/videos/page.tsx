"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function VideosPage() {
  return (
    <PhasePreviewPage
      title="Video Studio"
      phase={4}
      description="Compose declarative multi-track video projects over reusable templates and monitor FFmpeg/Remotion renders."
      requiredPermissions={[PERMISSIONS.VIDEOS_READ]}
      plannedEndpoints={[
        "GET /api/v1/video-templates",
        "GET /api/v1/content-items/{id}/video-project",
        "PATCH /api/v1/video-projects/{id}",
        "POST /api/v1/video-projects/{id}/render",
        "GET /api/v1/render-jobs/{id}",
        "POST /api/v1/media-assets/upload-url",
      ]}
      deliverables={[
        "Template picker supporting 9:16, 16:9, and 1:1 aspect ratios",
        "Presigned media asset upload and synchronized caption preview",
        "Preview and final render job progress polling from worker-media",
      ]}
    />
  );
}
