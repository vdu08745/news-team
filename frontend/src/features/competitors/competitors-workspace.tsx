"use client";

import { ExternalLink, Plus, Search, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import { PlatformBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  useImportSocialPosts,
  useSocialPostsList,
} from "@/features/news/hooks";
import { useSourcesList } from "@/features/sources/hooks";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime, formatNumber } from "@/lib/utils";
import type { SourcePlatform } from "@/types/api";

const SOCIAL_PLATFORMS = ["TIKTOK", "FACEBOOK", "YOUTUBE", "X"] as const;

const ENGAGEMENT_METRICS: readonly {
  field: "views" | "likes" | "comments" | "shares";
  key: MessageKey;
}[] = [
  { field: "views", key: "competitors.engagement.views" },
  { field: "likes", key: "competitors.engagement.likes" },
  { field: "comments", key: "competitors.engagement.comments" },
  { field: "shares", key: "competitors.engagement.shares" },
];

export function CompetitorsWorkspace() {
  const t = useTranslations();
  const { activeProjectId } = useActiveProject();
  const { can } = usePermissions();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  const postsQuery = useSocialPostsList({
    projectId: activeProjectId,
    platform: platform || undefined,
    search,
    page,
    pageSize: 20,
  });

  const canImport = can(PERMISSIONS.SOCIAL_POSTS_IMPORT);
  const posts = postsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("competitors.title")}
          </h1>
        </div>

        {canImport ? (
          <Button onClick={() => setImportOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("competitors.actions.importSocialPost")}
          </Button>
        ) : null}
      </div>

      <ErrorBanner error={postsQuery.error} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{t("competitors.list.title")}</CardTitle>
              <CardDescription>
                {t("competitors.list.count", { count: formatNumber(postsQuery.data?.total ?? 0) })}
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
                  placeholder={t("competitors.filters.searchPlaceholder")}
                  className="h-8 w-56 pl-8 text-xs"
                />
              </div>
              <NativeSelect
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-36 text-xs"
              >
                <option value="">{t("competitors.filters.allPlatforms")}</option>
                {SOCIAL_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {t(`common.platforms.${p}`)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {postsQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={5} />
            </div>
          ) : posts.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title={t("competitors.empty.title")}
                description={t("competitors.empty.description")}
                action={
                  canImport ? (
                    <Button size="sm" onClick={() => setImportOpen(true)}>
                      <Plus className="h-4 w-4" />
                      {t("competitors.actions.importPost")}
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
                      <TableHead className="px-4 py-2.5">{t("competitors.table.authorPlatform")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("competitors.table.excerpt")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("competitors.table.engagement")}</TableHead>
                      <TableHead className="px-4 py-2.5">{t("competitors.table.published")}</TableHead>
                      <TableHead className="px-4 py-2.5 text-right">{t("competitors.table.link")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {posts.map((post) => (
                      <TableRow key={post.id} className="hover:bg-muted/50">
                        <TableCell className="whitespace-normal px-4 py-3">
                          <div className="font-medium text-foreground">
                            {post.author_handle}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <PlatformBadge platform={post.platform} />
                            <span className="text-xs text-muted-foreground">
                              {post.source_name ?? t("common.labels.source")}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal max-w-md px-4 py-3 text-xs text-foreground/90">
                          {post.text_excerpt || "—"}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums">
                            {ENGAGEMENT_METRICS.map(({ field, key }) => {
                              const value = Number(post.engagement_metrics[field] ?? 0);
                              return (
                                <span
                                  key={field}
                                  title={t(key, { count: formatNumber(value) })}
                                  className="whitespace-nowrap"
                                >
                                  {t(key, {
                                    count: formatNumber(value, {
                                      notation: "compact",
                                      maximumFractionDigits: 1,
                                    }),
                                  })}
                                </span>
                              );
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                          {formatDateTime(
                            post.published_at ?? post.fetched_at
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-right">
                          <a
                            href={post.post_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                          >
                            {t("common.actions.open")} <ExternalLink className="h-3 w-3" />
                          </a>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination
                page={page}
                pageSize={20}
                total={postsQuery.data?.total ?? 0}
                hasNext={postsQuery.data?.has_next ?? false}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <ImportSocialPostModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        projectId={activeProjectId}
      />
    </div>
  );
}

function ImportSocialPostModal({
  open,
  onClose,
  projectId,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
}) {
  const sourcesQuery = useSourcesList({
    projectId,
    page: 1,
    pageSize: 50,
  });
  const importMutation = useImportSocialPosts();
  const { t, tx } = useI18n();

  const [sourceId, setSourceId] = useState("");
  const [platform, setPlatform] = useState<SourcePlatform>("TIKTOK");
  const [externalId, setExternalId] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [authorHandle, setAuthorHandle] = useState("");
  const [textExcerpt, setTextExcerpt] = useState("");
  const [views, setViews] = useState("0");
  const [likes, setLikes] = useState("0");

  const sources = sourcesQuery.data?.items ?? [];
  const effectiveSourceId = sourceId || sources[0]?.id || "";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveSourceId) {
      return;
    }
    await importMutation.mutateAsync({
      source_id: effectiveSourceId,
      posts: [
        {
          platform,
          external_post_id: externalId.trim(),
          post_url: postUrl.trim(),
          author_handle: authorHandle.trim(),
          text_excerpt: textExcerpt.trim() || null,
          engagement_metrics: {
            views: Number(views || 0),
            likes: Number(likes || 0),
            comments: 0,
            shares: 0,
          },
        },
      ],
    });
    setExternalId("");
    setPostUrl("");
    setAuthorHandle("");
    setTextExcerpt("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("competitors.form.title")}
      description={t("competitors.form.description")}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner error={importMutation.error} />

        <div>
          <Label htmlFor="import-source">{t("competitors.form.source")}</Label>
          <NativeSelect
            id="import-source"
            required
            value={effectiveSourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="mt-1"
          >
            {sources.length === 0 ? (
              <option value="">{t("competitors.form.noSources")}</option>
            ) : (
              sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({tx(`common.platforms.${s.platform}`, s.platform)})
                </option>
              ))
            )}
          </NativeSelect>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="import-platform">{t("common.labels.platform")}</Label>
            <NativeSelect
              id="import-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as SourcePlatform)}
              className="mt-1"
            >
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {t(`common.platforms.${p}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="import-ext-id">{t("competitors.form.externalPostId")}</Label>
            <Input
              id="import-ext-id"
              required
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
              placeholder="post-12345"
              className="mt-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="import-author">{t("competitors.form.authorHandle")}</Label>
            <Input
              id="import-author"
              required
              value={authorHandle}
              onChange={(e) => setAuthorHandle(e.target.value)}
              placeholder="@techcreator"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="import-url">{t("competitors.form.postUrl")}</Label>
            <Input
              id="import-url"
              type="url"
              required
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://www.tiktok.com/@creator/video/123"
              className="mt-1"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="import-text">{t("competitors.form.excerpt")}</Label>
          <textarea
            id="import-text"
            rows={3}
            maxLength={1000}
            value={textExcerpt}
            onChange={(e) => setTextExcerpt(e.target.value)}
            placeholder={t("competitors.form.excerptPlaceholder")}
            className="mt-1 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm focus:border-ring focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="import-views">{t("competitors.form.views")}</Label>
            <Input
              id="import-views"
              type="number"
              min={0}
              value={views}
              onChange={(e) => setViews(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="import-likes">{t("competitors.form.likes")}</Label>
            <Input
              id="import-likes"
              type="number"
              min={0}
              value={likes}
              onChange={(e) => setLikes(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={importMutation.isPending || !effectiveSourceId}
          >
            {importMutation.isPending ? t("competitors.actions.importing") : t("competitors.actions.importPost")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
