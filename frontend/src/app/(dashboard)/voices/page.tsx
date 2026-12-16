"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function VoicesPage() {
  return (
    <PhasePreviewPage
      page="voices"
      phase={4}
      requiredPermissions={[PERMISSIONS.VOICES_READ]}
      plannedEndpoints={[
        "GET /api/v1/tts/providers",
        "GET /api/v1/tts/voices",
        "POST /api/v1/content-items/{id}/voices/generate",
        "GET /api/v1/voice-assets/{id}",
      ]}
    />
  );
}
