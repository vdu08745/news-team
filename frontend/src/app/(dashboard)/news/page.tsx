"use client";

import { PhasePreviewPage } from "@/components/shared/phase-placeholder-page";
import { PERMISSIONS } from "@/lib/rbac";

export default function NewsPage() {
  return (
    <PhasePreviewPage
      title="News Feed"
      phase={2}
      description="Searchable and filterable normalized articles ingested from RSS feeds and permitted website APIs."
      requiredPermissions={[PERMISSIONS.ARTICLES_READ]}
      plannedEndpoints={[
        "GET /api/v1/articles",
        "GET /api/v1/articles/{id}",
      ]}
      deliverables={[
        "Normalized article metadata (title, canonical URL, author, published timestamp, language)",
        "Copyright-safe short excerpt (<= 500 chars) and deduplication hash",
        "Server-side search, source filtering, and pagination",
      ]}
    />
  );
}
