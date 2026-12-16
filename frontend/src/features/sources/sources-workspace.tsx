"use client";

import {
  Activity,
  History,
  Pencil,
  Play,
  Plus,
  Power,
  Rss,
  Search,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import {
  AccessStatusBadge,
  PlatformBadge,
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
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import {
  useDeleteSource,
  usePollSource,
  useSourceRuns,
  useSourcesList,
  useUpdateSource,
} from "@/features/sources/hooks";
import {
  AddSourceModal,
  EditSourceModal,
  PLATFORMS,
  SOURCE_TYPE_LABELS,
} from "@/features/sources/source-form-modals";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import type { NewsSourceRead } from "@/types/api";

export function SourcesWorkspace() {
  const { activeProjectId } = useActiveProject();
  const { can } = usePermissions();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [runsSource, setRunsSource] = useState<NewsSourceRead | null>(null);
  const [editSource, setEditSource] = useState<NewsSourceRead | null>(null);
  const [pollFeedback, setPollFeedback] = useState<string | null>(null);

  const sourcesQuery = useSourcesList({
    projectId: activeProjectId,
    search,
    platform: platformFilter,
    accessStatus: statusFilter,
    page,
    pageSize: 15,
  });

  const updateSource = useUpdateSource();
  const deleteSource = useDeleteSource();
  const pollSource = usePollSource();

  const canWrite = can(PERMISSIONS.SOURCES_WRITE);
  const canPoll = can(PERMISSIONS.SOURCES_POLL);

  const sources = sourcesQuery.data?.items ?? [];

  const handleToggleEnabled = async (source: NewsSourceRead) => {
    await updateSource.mutateAsync({
      sourceId: source.id,
      payload: { enabled: !source.enabled },
    });
  };

  const handleDelete = (source: NewsSourceRead) => {
    if (
      window.confirm(
        `Delete source "${source.name}"? Already collected articles are kept.`
      )
    ) {
      deleteSource.mutate(source.id);
    }
  };

  const handlePoll = async (source: NewsSourceRead) => {
    setPollFeedback(null);
    const res = await pollSource.mutateAsync({
      sourceId: source.id,
      mode: "sync",
    });
    if (res.run) {
      setPollFeedback(
        `${source.name}: ${res.run.status} (fetched ${res.run.items_fetched}, created ${res.run.items_created}, deduped ${res.run.items_deduplicated})`
      );
    } else {
      setPollFeedback(`${source.name}: queued background poll (${res.task_id})`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sources &amp; Ingestion
          </h1>
        </div>

        {canWrite ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Source
          </Button>
        ) : null}
      </div>

      {pollFeedback ? (
        <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
          <span>{pollFeedback}</span>
          <button
            type="button"
            onClick={() => setPollFeedback(null)}
            className="text-xs font-medium text-sky-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <ErrorBanner
        error={
          sourcesQuery.error ?? pollSource.error ?? updateSource.error ?? deleteSource.error
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Configured Sources</CardTitle>
              <CardDescription>
                {activeProjectId
                  ? "Showing org-wide shared sources and active project sources."
                  : "Showing all accessible sources across the organization."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name or URL..."
                  className="h-8 w-52 pl-8 text-xs"
                />
              </div>
              <Select
                value={platformFilter}
                onChange={(e) => {
                  setPlatformFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-36 text-xs"
              >
                <option value="">All Platforms</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-40 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="RATE_LIMITED">RATE_LIMITED</option>
                <option value="AUTH_REQUIRED">AUTH_REQUIRED</option>
                <option value="ERROR">ERROR</option>
                <option value="UNSUPPORTED">UNSUPPORTED</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {sourcesQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={5} />
            </div>
          ) : sources.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Rss className="h-5 w-5" />}
                title="No sources configured yet"
                description="Paste any news site, category page, feed, or social profile URL. Feeds and sitemaps are detected automatically."
                action={
                  canWrite ? (
                    <Button size="sm" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-4 w-4" />
                      Add First Source
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-y border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Source</th>
                      <th className="px-4 py-2.5">Platform / Method</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Reliability</th>
                      <th className="px-4 py-2.5">Last Polled</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sources.map((src) => (
                      <tr key={src.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {src.name}
                          </div>
                          <div className="max-w-xs truncate text-xs text-slate-500">
                            {src.url}
                          </div>
                          {src.last_error ? (
                            <div className="mt-1 max-w-xs truncate text-xs text-rose-600">
                              {src.last_error}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <PlatformBadge platform={src.platform} />
                            <Badge variant="neutral">
                              {src.collection_method}
                            </Badge>
                          </div>
                          <div className="mt-1 text-xs text-slate-500">
                            {SOURCE_TYPE_LABELS[src.source_type] ?? src.source_type} • every{" "}
                            {Math.round(src.polling_interval_sec / 60)}m
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <AccessStatusBadge status={src.access_status} />
                            <span className="text-[11px] text-slate-500">
                              {src.enabled ? "Enabled" : "Paused"}
                              {src.consecutive_failures > 0
                                ? ` • ${src.consecutive_failures} fail(s)`
                                : ""}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          {Number(src.reliability_score).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {src.last_polled_at
                            ? formatDateTime(src.last_polled_at)
                            : "Never"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canPoll &&
                            src.collection_method !== "MANUAL_IMPORT" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={pollSource.isPending}
                                onClick={() => handlePoll(src)}
                                title="Poll now"
                              >
                                <Play className="h-3.5 w-3.5" />
                                Poll
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setRunsSource(src)}
                              title="View run history"
                            >
                              <History className="h-3.5 w-3.5" />
                            </Button>
                            {canWrite ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditSource(src)}
                                  title="Edit source"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleToggleEnabled(src)}
                                  title={
                                    src.enabled ? "Pause polling" : "Enable polling"
                                  }
                                >
                                  <Power
                                    className={`h-3.5 w-3.5 ${
                                      src.enabled
                                        ? "text-emerald-600"
                                        : "text-slate-400"
                                    }`}
                                  />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDelete(src)}
                                  title="Delete source"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                page={page}
                pageSize={15}
                total={sourcesQuery.data?.total ?? 0}
                hasNext={sourcesQuery.data?.has_next ?? false}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <AddSourceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        projectId={activeProjectId}
      />

      <EditSourceModal source={editSource} onClose={() => setEditSource(null)} />

      <SourceRunsModal
        source={runsSource}
        onClose={() => setRunsSource(null)}
      />
    </div>
  );
}

function SourceRunsModal({
  source,
  onClose,
}: {
  source: NewsSourceRead | null;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const runsQuery = useSourceRuns(source?.id ?? null, page);
  const runs = runsQuery.data?.items ?? [];

  return (
    <Modal
      open={Boolean(source)}
      onClose={onClose}
      title={source ? `Collection Runs: ${source.name}` : "Collection Runs"}
      description="Recent polling executions, deduplication counts, and error logs."
    >
      <ErrorBanner error={runsQuery.error} />
      {runsQuery.isLoading ? (
        <TableSkeleton rows={4} />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No runs recorded yet"
          description="Trigger a manual poll or wait for Celery Beat to schedule the first run."
        />
      ) : (
        <div className="space-y-3">
          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {runs.map((run) => (
              <div key={run.id} className="p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    variant={
                      run.status === "SUCCESS"
                        ? "success"
                        : run.status === "FAILED"
                        ? "danger"
                        : "warning"
                    }
                  >
                    {run.status}
                  </Badge>
                  <span className="text-slate-500">
                    {formatDateTime(run.started_at)}
                  </span>
                </div>
                <div className="mt-1.5 flex gap-4 text-slate-600">
                  <span>Fetched: {run.items_fetched}</span>
                  <span>Created: {run.items_created}</span>
                  <span>Deduped: {run.items_deduplicated}</span>
                </div>
                {run.error_message ? (
                  <p className="mt-1.5 rounded bg-rose-50 p-2 text-rose-700">
                    {run.error_message}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          <Pagination
            page={page}
            pageSize={10}
            total={runsQuery.data?.total ?? 0}
            hasNext={runsQuery.data?.has_next ?? false}
            onPageChange={setPage}
          />
        </div>
      )}
    </Modal>
  );
}
