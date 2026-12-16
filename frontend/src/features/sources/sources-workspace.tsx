"use client";

import {
  Activity,
  History,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Power,
  Rss,
  Search,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import {
  AccessStatusBadge,
  PlatformBadge,
} from "@/components/shared/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  SOURCE_TYPE_LABEL_KEYS,
} from "@/features/sources/source-form-modals";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import type { NewsSourceRead } from "@/types/api";

export function SourcesWorkspace() {
  const { t, tx } = useI18n();
  const { activeProjectId } = useActiveProject();
  const { can } = usePermissions();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [runsSource, setRunsSource] = useState<NewsSourceRead | null>(null);
  const [editSource, setEditSource] = useState<NewsSourceRead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NewsSourceRead | null>(null);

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

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    await deleteSource.mutateAsync(deleteTarget.id);
    setDeleteTarget(null);
    toast.success(t("sources.toast.deleted", { name }));
  };

  const handlePoll = (source: NewsSourceRead) => {
    toast.promise(pollSource.mutateAsync({ sourceId: source.id, mode: "sync" }), {
      loading: t("sources.toast.polling", { name: source.name }),
      success: (res) =>
        res.run
          ? {
              message: t("sources.toast.pollSuccess", {
                name: source.name,
                count: res.run.items_created,
              }),
              description: t("sources.toast.pollDetail", {
                status: tx(`sources.runStatus.${res.run.status}`, res.run.status),
                fetched: res.run.items_fetched,
                duplicates: res.run.items_deduplicated,
              }),
            }
          : { message: t("sources.toast.pollQueued", { name: source.name }) },
      error: (err) => ({
        message: t("sources.toast.pollFailed", { name: source.name }),
        description: err instanceof Error ? err.message : undefined,
      }),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("sources.page.title")}
          </h1>
        </div>

        {canWrite ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("sources.page.addSource")}
          </Button>
        ) : null}
      </div>

      <ErrorBanner error={sourcesQuery.error ?? updateSource.error} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{t("sources.list.title")}</CardTitle>
              <CardDescription>
                {activeProjectId
                  ? t("sources.list.descriptionProject")
                  : t("sources.list.descriptionAll")}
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
                  placeholder={t("sources.filters.searchPlaceholder")}
                  className="h-8 w-52 pl-8 text-xs"
                />
              </div>
              <NativeSelect
                value={platformFilter}
                onChange={(e) => {
                  setPlatformFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-36 text-xs"
              >
                <option value="">{t("sources.filters.allPlatforms")}</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {tx(`common.platforms.${p}`, p)}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-40 text-xs"
              >
                <option value="">{t("sources.filters.allStatuses")}</option>
                <option value="ACTIVE">{t("common.accessStatus.ACTIVE")}</option>
                <option value="RATE_LIMITED">{t("common.accessStatus.RATE_LIMITED")}</option>
                <option value="AUTH_REQUIRED">{t("common.accessStatus.AUTH_REQUIRED")}</option>
                <option value="ERROR">{t("common.accessStatus.ERROR")}</option>
                <option value="UNSUPPORTED">{t("common.accessStatus.UNSUPPORTED")}</option>
              </NativeSelect>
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
                title={t("sources.empty.title")}
                description={t("sources.empty.description")}
                action={
                  canWrite ? (
                    <Button size="sm" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-4 w-4" />
                      {t("sources.empty.addFirst")}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
                    <TableRow>
                      <TableHead className="px-4 py-2.5">{t("sources.table.source")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("sources.table.platformMethod")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("sources.table.status")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("sources.table.reliability")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("sources.table.lastPolled")}</TableHead>
                      <TableHead className="px-4 py-2.5 text-right">{t("sources.table.actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sources.map((src) => (
                      <TableRow key={src.id} className="hover:bg-muted/50">
                        <TableCell className="whitespace-normal px-4 py-3">
                          <div className="font-medium text-foreground">
                            {src.name}
                          </div>
                          <div className="max-w-xs truncate text-xs text-muted-foreground">
                            {src.url}
                          </div>
                          {src.last_error ? (
                            <div className="mt-1 max-w-xs truncate text-xs text-destructive">
                              {src.last_error}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <PlatformBadge platform={src.platform} />
                            <Badge variant="neutral">
                              {tx(`sources.methods.${src.collection_method}`, src.collection_method)}
                            </Badge>
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {SOURCE_TYPE_LABEL_KEYS[src.source_type]
                              ? t(SOURCE_TYPE_LABEL_KEYS[src.source_type])
                              : src.source_type}{" "}
                            •{" "}
                            {t("sources.table.every", {
                              minutes: Math.round(src.polling_interval_sec / 60),
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <AccessStatusBadge status={src.access_status} />
                            <span className="text-[11px] text-muted-foreground">
                              {src.enabled ? t("common.labels.enabled") : t("sources.table.paused")}
                              {src.consecutive_failures > 0
                                ? ` • ${t("sources.table.failures", { count: src.consecutive_failures })}`
                                : ""}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 font-mono text-xs text-foreground/90">
                          {Number(src.reliability_score).toFixed(2)}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                          {src.last_polled_at
                            ? formatDateTime(src.last_polled_at)
                            : t("common.labels.never")}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canPoll && src.collection_method !== "MANUAL_IMPORT" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={pollSource.isPending}
                                onClick={() => handlePoll(src)}
                              >
                                <Play />
                                {t("sources.actions.poll")}
                              </Button>
                            ) : null}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label={t("sources.actions.menu")}>
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem onSelect={() => setRunsSource(src)}>
                                  <History />
                                  {t("sources.actions.runHistory")}
                                </DropdownMenuItem>
                                {canWrite ? (
                                  <>
                                    <DropdownMenuItem onSelect={() => setEditSource(src)}>
                                      <Pencil />
                                      {t("common.actions.edit")}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onSelect={() => handleToggleEnabled(src)}>
                                      <Power />
                                      {src.enabled ? t("sources.actions.pause") : t("sources.actions.resume")}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onSelect={() => setDeleteTarget(src)}
                                    >
                                      <Trash2 />
                                      {t("common.actions.delete")}
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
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

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("sources.delete.title", { name: deleteTarget?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("sources.delete.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <ErrorBanner error={deleteSource.error} />
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteSource.isPending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleteSource.isPending ? t("common.actions.deleting") : t("sources.delete.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
  const { t, tx } = useI18n();
  const [page, setPage] = useState(1);
  const runsQuery = useSourceRuns(source?.id ?? null, page);
  const runs = runsQuery.data?.items ?? [];

  return (
    <Modal
      open={Boolean(source)}
      onClose={onClose}
      title={
        source ? t("sources.runs.title", { name: source.name }) : t("sources.runs.titleFallback")
      }
      description={t("sources.runs.description")}
    >
      <ErrorBanner error={runsQuery.error} />
      {runsQuery.isLoading ? (
        <TableSkeleton rows={4} />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title={t("sources.runs.emptyTitle")}
          description={t("sources.runs.emptyDescription")}
        />
      ) : (
        <div className="space-y-3">
          <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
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
                    {tx(`sources.runStatus.${run.status}`, run.status)}
                  </Badge>
                  <span className="text-muted-foreground">
                    {formatDateTime(run.started_at)}
                  </span>
                </div>
                <div className="mt-1.5 flex gap-4 text-muted-foreground">
                  <span>{t("sources.runs.fetched", { count: run.items_fetched })}</span>
                  <span>{t("sources.runs.created", { count: run.items_created })}</span>
                  <span>{t("sources.runs.deduped", { count: run.items_deduplicated })}</span>
                </div>
                {run.error_message ? (
                  <p className="mt-1.5 rounded bg-destructive/10 p-2 text-destructive">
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
