"use client";

import { ExternalLink, Plus, Search, Users } from "lucide-react";
import { useState, type FormEvent } from "react";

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
import { PERMISSIONS } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import type { SourcePlatform } from "@/types/api";

export function CompetitorsWorkspace() {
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
            Competitor Intelligence
          </h1>
        </div>

        {canImport ? (
          <Button onClick={() => setImportOpen(true)}>
            <Plus className="h-4 w-4" />
            Import Social Post
          </Button>
        ) : null}
      </div>

      <ErrorBanner error={postsQuery.error} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Monitored Social Posts</CardTitle>
              <CardDescription>
                {postsQuery.data?.total ?? 0} posts tracked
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
                  placeholder="Search handle or text..."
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
                <option value="">All Platforms</option>
                <option value="TIKTOK">TIKTOK</option>
                <option value="FACEBOOK">FACEBOOK</option>
                <option value="YOUTUBE">YOUTUBE</option>
                <option value="X">X</option>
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
                title="No social posts tracked yet"
                description="Import posts from an authorized KOL/competitor source or configure an official API integration."
                action={
                  canImport ? (
                    <Button size="sm" onClick={() => setImportOpen(true)}>
                      <Plus className="h-4 w-4" />
                      Import Post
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
                      <TableHead className="px-4 py-2.5">Author / Platform</TableHead>
                      <TableHead className="px-4 py-2.5">Excerpt</TableHead>
                      <TableHead className="px-4 py-2.5">Engagement</TableHead>
                      <TableHead className="px-4 py-2.5">Published</TableHead>
                      <TableHead className="px-4 py-2.5 text-right">Link</TableHead>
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
                              {post.source_name ?? "Source"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal max-w-md px-4 py-3 text-xs text-foreground/90">
                          {post.text_excerpt || "—"}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                          <div className="flex flex-wrap gap-2 font-mono">
                            <span>V:{post.engagement_metrics.views ?? 0}</span>
                            <span>L:{post.engagement_metrics.likes ?? 0}</span>
                            <span>C:{post.engagement_metrics.comments ?? 0}</span>
                            <span>S:{post.engagement_metrics.shares ?? 0}</span>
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
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline"
                          >
                            Open <ExternalLink className="h-3 w-3" />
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
      title="Import Competitor / KOL Social Post"
      description="Manual compliant import of a public social post into a configured source."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner error={importMutation.error} />

        <div>
          <Label htmlFor="import-source">Source</Label>
          <NativeSelect
            id="import-source"
            required
            value={effectiveSourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="mt-1"
          >
            {sources.length === 0 ? (
              <option value="">No sources available (create one first)</option>
            ) : (
              sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.platform})
                </option>
              ))
            )}
          </NativeSelect>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="import-platform">Platform</Label>
            <NativeSelect
              id="import-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as SourcePlatform)}
              className="mt-1"
            >
              <option value="TIKTOK">TIKTOK</option>
              <option value="FACEBOOK">FACEBOOK</option>
              <option value="YOUTUBE">YOUTUBE</option>
              <option value="X">X</option>
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="import-ext-id">External Post ID</Label>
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
            <Label htmlFor="import-author">Author Handle</Label>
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
            <Label htmlFor="import-url">Post URL</Label>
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
          <Label htmlFor="import-text">Excerpt / Caption</Label>
          <textarea
            id="import-text"
            rows={3}
            maxLength={1000}
            value={textExcerpt}
            onChange={(e) => setTextExcerpt(e.target.value)}
            placeholder="Brief post caption or transcript excerpt..."
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-ring focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="import-views">Views</Label>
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
            <Label htmlFor="import-likes">Likes</Label>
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
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={importMutation.isPending || !effectiveSourceId}
          >
            {importMutation.isPending ? "Importing..." : "Import Post"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
