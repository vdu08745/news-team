"use client";

import {
  ExternalLink,
  Flame,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import {
  PlatformBadge,
  VerificationBadge,
} from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  useEventDetail,
  useEventsList,
  useReclusterEvents,
} from "@/features/trends/hooks";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";

export function TrendingWorkspace() {
  const { activeProjectId } = useActiveProject();
  const { can } = usePermissions();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [verificationFilter, setVerificationFilter] = useState("");
  const [sort, setSort] = useState<"trend_score" | "latest_updated_at">(
    "trend_score"
  );
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [clusterMessage, setClusterMessage] = useState<string | null>(null);

  const eventsQuery = useEventsList({
    projectId: activeProjectId,
    verificationStatus: verificationFilter,
    search,
    sort,
    page,
    pageSize: 15,
  });
  const detailQuery = useEventDetail(selectedEventId);
  const recluster = useReclusterEvents();

  const canRecluster = can(PERMISSIONS.EVENTS_VERIFY);
  const events = eventsQuery.data?.items ?? [];

  const handleRecluster = async () => {
    setClusterMessage(null);
    const res = await recluster.mutateAsync();
    setClusterMessage(
      `Clustered ${res.clustered_articles} articles & ${res.clustered_social_posts} social posts (${res.events_created} new events, ${res.events_updated} updated).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Trending Events
          </h1>
        </div>

        {canRecluster ? (
          <Button
            variant="outline"
            onClick={handleRecluster}
            disabled={recluster.isPending}
          >
            <RefreshCw
              className={`h-4 w-4 ${recluster.isPending ? "animate-spin" : ""}`}
            />
            {recluster.isPending ? "Clustering..." : "Cluster & Score Now"}
          </Button>
        ) : null}
      </div>

      {clusterMessage ? (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span>{clusterMessage}</span>
          <button
            type="button"
            onClick={() => setClusterMessage(null)}
            className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <ErrorBanner error={eventsQuery.error ?? recluster.error} />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={selectedEventId ? "lg:col-span-7" : "lg:col-span-12"}>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Clustered Events</CardTitle>
                  <CardDescription>
                    {eventsQuery.data?.total ?? 0} detected story clusters
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search events..."
                      className="h-8 w-48 pl-8 text-xs"
                    />
                  </div>
                  <NativeSelect
                    value={verificationFilter}
                    onChange={(e) => {
                      setVerificationFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 w-40 text-xs"
                  >
                    <option value="">All Verification</option>
                    <option value="UNVERIFIED">UNVERIFIED</option>
                    <option value="CORROBORATED">CORROBORATED</option>
                    <option value="CONFIRMED">CONFIRMED</option>
                    <option value="DISPUTED">DISPUTED</option>
                  </NativeSelect>
                  <NativeSelect
                    value={sort}
                    onChange={(e) =>
                      setSort(
                        e.target.value as "trend_score" | "latest_updated_at"
                      )
                    }
                    className="h-8 w-36 text-xs"
                  >
                    <option value="trend_score">Top Trend Score</option>
                    <option value="latest_updated_at">Most Recent</option>
                  </NativeSelect>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {eventsQuery.isLoading ? (
                <div className="p-5">
                  <TableSkeleton rows={5} />
                </div>
              ) : events.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<Flame className="h-5 w-5" />}
                    title="No trending events yet"
                    description="Ingest articles or social posts first, then run clustering to group related coverage into events."
                  />
                </div>
              ) : (
                <>
                  <div className="divide-y divide-border">
                    {events.map((evt) => {
                      const isSelected = evt.id === selectedEventId;
                      return (
                        <button
                          key={evt.id}
                          type="button"
                          onClick={() => setSelectedEventId(evt.id)}
                          className={`w-full px-5 py-4 text-left transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-sky-50/70"
                              : "hover:bg-muted/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <VerificationBadge
                                  status={evt.verification_status}
                                />
                                {evt.category ? (
                                  <Badge variant="purple">{evt.category}</Badge>
                                ) : null}
                                <span className="text-xs text-muted-foreground">
                                  {evt.article_count} articles •{" "}
                                  {evt.social_post_count} social
                                </span>
                              </div>
                              <h3 className="text-sm font-semibold text-foreground">
                                {evt.title}
                              </h3>
                              {evt.summary ? (
                                <p className="line-clamp-2 text-xs text-muted-foreground">
                                  {evt.summary}
                                </p>
                              ) : null}
                            </div>

                            <div className="shrink-0 text-right">
                              <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                                <Flame className="h-3.5 w-3.5" />
                                {Number(evt.trend_score).toFixed(1)}
                              </div>
                              <div className="mt-1.5 text-[11px] text-muted-foreground">
                                {formatDateTime(evt.latest_updated_at)}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <Pagination
                    page={page}
                    pageSize={15}
                    total={eventsQuery.data?.total ?? 0}
                    hasNext={eventsQuery.data?.has_next ?? false}
                    onPageChange={setPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {selectedEventId ? (
          <div className="lg:col-span-5">
            <Card className="sticky top-6">
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Cluster Sources &amp; Score History
                  </CardTitle>
                  <CardDescription>
                    Linked coverage &amp; trend score snapshots
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEventId(null)}
                  aria-label="Close drawer"
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </CardHeader>

              <CardContent className="space-y-5">
                <ErrorBanner error={detailQuery.error} />
                {detailQuery.isLoading ? (
                  <TableSkeleton rows={4} />
                ) : detailQuery.data ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <VerificationBadge
                          status={detailQuery.data.verification_status}
                        />
                        {detailQuery.data.category ? (
                          <Badge variant="purple">
                            {detailQuery.data.category}
                          </Badge>
                        ) : null}
                        <Badge variant="warning">
                          Score:{" "}
                          {Number(detailQuery.data.trend_score).toFixed(2)}
                        </Badge>
                      </div>
                      <h4 className="font-semibold text-foreground">
                        {detailQuery.data.title}
                      </h4>
                      {detailQuery.data.summary ? (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {detailQuery.data.summary}
                        </p>
                      ) : null}
                      {detailQuery.data.entities.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {detailQuery.data.entities.map((ent, idx) => (
                            <span
                              key={`${ent.name}-${idx}`}
                              className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[11px] text-foreground/90"
                            >
                              <Sparkles className="h-2.5 w-2.5 text-muted-foreground" />
                              {ent.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {detailQuery.data.trend_history.length > 0 ? (
                      <div>
                        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Trend Score Evolution
                        </div>
                        <div className="flex h-16 items-end gap-1 rounded-lg border border-border bg-muted/40 p-2">
                          {(() => {
                            const history =
                              detailQuery.data.trend_history.slice(-20);
                            const maxScore = Math.max(
                              1,
                              ...history.map((h) => h.score)
                            );
                            return history.map((pt, idx) => (
                              <div
                                key={`${pt.ts}-${idx}`}
                                title={`${formatDateTime(pt.ts)} • Score ${pt.score.toFixed(1)} (${pt.count} items)`}
                                className="flex-1 rounded-t bg-amber-400"
                                style={{
                                  height: `${Math.max(
                                    12,
                                    Math.round((pt.score / maxScore) * 100)
                                  )}%`,
                                }}
                              />
                            ));
                          })()}
                        </div>
                      </div>
                    ) : null}

                    <div>
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Clustered Articles ({detailQuery.data.articles.length})
                      </div>
                      <div className="max-h-60 space-y-2 overflow-y-auto">
                        {detailQuery.data.articles.map((art) => (
                          <div
                            key={art.article_id}
                            className="rounded-lg border border-border p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="info">
                                {art.source_name ?? "Source"}
                              </Badge>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                sim {Number(art.similarity_score).toFixed(2)}
                              </span>
                            </div>
                            <div className="mt-1 font-medium text-foreground">
                              {art.title}
                            </div>
                            <a
                              href={art.canonical_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-sky-600 hover:underline"
                            >
                              Open source{" "}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>

                    {detailQuery.data.social_posts.length > 0 ? (
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Social Posts ({detailQuery.data.social_posts.length})
                        </div>
                        <div className="max-h-48 space-y-2 overflow-y-auto">
                          {detailQuery.data.social_posts.map((post) => (
                            <div
                              key={post.social_post_id}
                              className="rounded-lg border border-border p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <PlatformBadge platform={post.platform} />
                                <span className="font-medium text-foreground/90">
                                  {post.author_handle}
                                </span>
                              </div>
                              {post.text_excerpt ? (
                                <p className="mt-1 text-muted-foreground">
                                  {post.text_excerpt}
                                </p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
