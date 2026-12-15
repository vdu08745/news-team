"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function CompetitorsPage() {
  return (
    <PhasePreviewPage
      title="Competitor Intelligence"
      phase={2}
      description="Monitor KOL/KOC accounts, public figures, and social channel activity via authorized adapters and manual imports."
      requiredPermissions={[PERMISSIONS.SOCIAL_POSTS_READ]}
      plannedEndpoints={[
        "GET /api/v1/social-posts",
        "POST /api/v1/social-posts/import",
      ]}
      deliverables={[
        "Searchable competitor post feed across TikTok, Facebook, and public figures",
        "Topic overlap with clustered news events",
        "Official OAuth / manual JSON import workflow compliant with platform ToS",
      ]}
    />
  );
}
