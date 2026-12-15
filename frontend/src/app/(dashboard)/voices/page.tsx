"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function VoicesPage() {
  return (
    <PhasePreviewPage
      title="Voice Studio"
      phase={4}
      description="Synthesize voiceovers from approved scripts using pluggable TTS providers and manage voice assets in S3/MinIO."
      requiredPermissions={[PERMISSIONS.VOICES_READ]}
      plannedEndpoints={[
        "GET /api/v1/tts/providers",
        "GET /api/v1/tts/voices",
        "POST /api/v1/content-items/{id}/voices/generate",
        "GET /api/v1/voice-assets/{id}",
      ]}
      deliverables={[
        "Multi-provider TTS selector (OpenAI TTS, ElevenLabs, Google Cloud TTS)",
        "Speed, pitch, and pronunciation override controls",
        "Audio playback and active voice asset selection for Video Studio",
      ]}
    />
  );
}
