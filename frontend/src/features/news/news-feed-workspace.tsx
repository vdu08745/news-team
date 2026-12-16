"use client";

import { ExternalLink, Newspaper, Search } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/native-select";
import { useArticlesList } from "@/features/news/hooks";
import { useSourcesList } from "@/features/sources/hooks";
import { useActiveProject } from "@/hooks/use-auth";

import { formatDateTime, formatNumber } from "@/lib/utils";
import type { ArticleRead } from "@/types/api";

export function NewsFeedWorkspace() {
  const t = useTranslations();
  const { activeProjectId } = useActiveProject();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [selectedArticle, setSelectedArticle] = useState<ArticleRead | null>(
    null
  );

  const sourcesQuery = useSourcesList({
    projectId: activeProjectId,
    page: 1,
    pageSize: 50,
  });
  const articlesQuery = useArticlesList({
    projectId: activeProjectId,
    sourceId: sourceId || undefined,
    search,
    page,
    pageSize: 20,
  });

  const articles = articlesQuery.data?.items ?? [];
  const sources = sourcesQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("nav.items.news.label")}
        </h1>
      </div>

      <ErrorBanner error={articlesQuery.error} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{t("news.list.title")}</CardTitle>
              <CardDescription>
                {t("news.list.count", { count: formatNumber(articlesQuery.data?.total ?? 0) })}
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
                  placeholder={t("news.filters.searchPlaceholder")}
                  className="h-8 w-60 pl-8 text-xs"
                />
              </div>
              <NativeSelect
                value={sourceId}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-48 text-xs"
              >
                <option value="">{t("news.filters.allSources")}</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {articlesQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={6} />
            </div>
          ) : articles.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Newspaper className="h-5 w-5" />}
                title={t("news.empty.title")}
                description={t("news.empty.description")}
              />
            </div>
          ) : (
            <>
              <div className="divide-y divide-border">
                {articles.map((article) => (
                  <div
                    key={article.id}
                    onClick={() => setSelectedArticle(article)}
                    className="flex cursor-pointer flex-col gap-2 px-5 py-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info">
                          {article.source_name ?? t("news.item.source")}
                        </Badge>
                        {article.has_embedding ? (
                          <Badge variant="success">{t("news.item.embedded")}</Badge>
                        ) : (
                          <Badge variant="neutral">{t("news.item.pendingVector")}</Badge>
                        )}
                        {article.author ? (
                          <span className="text-xs text-muted-foreground">
                            {t("news.item.byAuthor", { author: article.author })}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {article.title}
                      </h3>
                      {article.excerpt ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {article.excerpt}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      <div>
                        {formatDateTime(
                          article.published_at ?? article.fetched_at
                        )}
                      </div>
                      <a
                        href={article.canonical_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1 inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400"
                      >
                        {t("news.item.source")} <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
              <Pagination
                page={page}
                pageSize={20}
                total={articlesQuery.data?.total ?? 0}
                hasNext={articlesQuery.data?.has_next ?? false}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(selectedArticle)}
        onClose={() => setSelectedArticle(null)}
        title={selectedArticle?.title ?? t("news.detail.fallbackTitle")}
        description={
          selectedArticle
            ? `${selectedArticle.source_name ?? t("news.item.source")} • ${formatDateTime(
                selectedArticle.published_at ?? selectedArticle.fetched_at
              )}`
            : undefined
        }
      >
        {selectedArticle ? (
          <div className="space-y-4 text-sm">
            {selectedArticle.excerpt ? (
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("news.detail.excerpt")}
                </div>
                <p className="mt-1 rounded-lg bg-muted/40 p-3 text-foreground/90">
                  {selectedArticle.excerpt}
                </p>
              </div>
            ) : null}
            {selectedArticle.ai_summary ? (
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("news.detail.aiSummary")}
                </div>
                <p className="mt-1 rounded-lg border border-sky-100 bg-sky-50/50 p-3 dark:border-sky-500/30 dark:bg-sky-500/10 text-foreground/90">
                  {selectedArticle.ai_summary}
                </p>
              </div>
            ) : null}
            <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
              <span className="truncate font-mono">
                {t("news.detail.hash", { hash: selectedArticle.url_hash.slice(0, 16) })}
              </span>
              <a
                href={selectedArticle.canonical_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                {t("news.detail.openCanonical")} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
