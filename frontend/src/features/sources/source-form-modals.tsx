"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Loader2,
  Map as MapIcon,
  Rss,
  Sparkles,
  Users,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { ErrorBanner } from "@/components/shared/error-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/native-select";
import {
  useCreateSource,
  useDiscoverSource,
  useUpdateSource,
} from "@/features/sources/hooks";
import { INTL_LOCALE, useI18n, type MessageKey, type TFunction } from "@/lib/i18n";
import { cn, formatDateTime } from "@/lib/utils";
import type {
  CollectionMethod,
  DiscoveredSourceCandidate,
  NewsSourceRead,
  NewsSourceUpdate,
  SourceDiscoverResponse,
  SourcePlatform,
  SourceType,
} from "@/types/api";

export const PLATFORMS: SourcePlatform[] = [
  "RSS",
  "WEB",
  "YOUTUBE",
  "TIKTOK",
  "FACEBOOK",
  "X",
];

export const SOURCE_TYPES: SourceType[] = [
  "NEWS_WEBSITE",
  "TIKTOK_ACCOUNT",
  "FACEBOOK_PAGE",
  "PUBLIC_FIGURE",
  "KOL_KOC_ACCOUNT",
];

export const COLLECTION_METHODS: CollectionMethod[] = [
  "RSS",
  "SITEMAP",
  "OFFICIAL_API",
  "AUTHORIZED_INTEGRATION",
  "MANUAL_IMPORT",
];

/** Message keys for source type labels; translate at render time with `t`. */
export const SOURCE_TYPE_LABEL_KEYS: Record<SourceType, MessageKey> = {
  NEWS_WEBSITE: "sources.sourceTypes.NEWS_WEBSITE",
  TIKTOK_ACCOUNT: "sources.sourceTypes.TIKTOK_ACCOUNT",
  FACEBOOK_PAGE: "sources.sourceTypes.FACEBOOK_PAGE",
  PUBLIC_FIGURE: "sources.sourceTypes.PUBLIC_FIGURE",
  KOL_KOC_ACCOUNT: "sources.sourceTypes.KOL_KOC_ACCOUNT",
};

const METHOD_LABEL_KEYS: Record<CollectionMethod, MessageKey> = {
  RSS: "sources.methods.RSS",
  SITEMAP: "sources.methods.SITEMAP",
  OFFICIAL_API: "sources.methods.OFFICIAL_API",
  AUTHORIZED_INTEGRATION: "sources.methods.AUTHORIZED_INTEGRATION",
  MANUAL_IMPORT: "sources.methods.MANUAL_IMPORT",
};

const METHOD_HINT_KEYS: Record<CollectionMethod, MessageKey> = {
  RSS: "sources.methodHints.RSS",
  SITEMAP: "sources.methodHints.SITEMAP",
  OFFICIAL_API: "sources.methodHints.OFFICIAL_API",
  AUTHORIZED_INTEGRATION: "sources.methodHints.AUTHORIZED_INTEGRATION",
  MANUAL_IMPORT: "sources.methodHints.MANUAL_IMPORT",
};

// ------------------------------------------------------------------ form model

interface SourceFormValues {
  name: string;
  url: string;
  platform: SourcePlatform;
  sourceType: SourceType;
  collectionMethod: CollectionMethod;
  intervalMinutes: string;
  reliability: string;
}

const EMPTY_FORM: SourceFormValues = {
  name: "",
  url: "",
  platform: "RSS",
  sourceType: "NEWS_WEBSITE",
  collectionMethod: "RSS",
  intervalMinutes: "15",
  reliability: "0.70",
};

function formFromCandidate(c: DiscoveredSourceCandidate): SourceFormValues {
  return {
    name: c.suggested_name,
    url: c.url,
    platform: c.platform,
    sourceType: c.source_type,
    collectionMethod: c.collection_method,
    intervalMinutes: String(Math.max(1, Math.round(c.polling_interval_sec / 60))),
    reliability: c.kind === "SOCIAL" ? "0.40" : "0.70",
  };
}

function formFromSource(s: NewsSourceRead): SourceFormValues {
  return {
    name: s.name,
    url: s.url,
    platform: s.platform,
    sourceType: s.source_type,
    collectionMethod: s.collection_method,
    intervalMinutes: String(Math.max(1, Math.round(s.polling_interval_sec / 60))),
    reliability: Number(s.reliability_score).toFixed(2),
  };
}

function intervalSeconds(v: SourceFormValues): number {
  return Math.min(86400, Math.max(60, Math.round(Number(v.intervalMinutes || 15) * 60)));
}

function reliabilityValue(v: SourceFormValues): number {
  return Math.min(1, Math.max(0, Number(v.reliability || 0.5)));
}

function SourceFields({
  values,
  onChange,
  showAdvanced,
  lockUrl,
}: {
  values: SourceFormValues;
  onChange: (patch: Partial<SourceFormValues>) => void;
  showAdvanced: boolean;
  lockUrl?: boolean;
}) {
  const { t, tx } = useI18n();
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="source-name">{t("sources.form.name")}</Label>
        <Input
          id="source-name"
          required
          minLength={2}
          maxLength={160}
          value={values.name}
          onChange={(e) => onChange({ name: e.target.value })}
          className="mt-1"
        />
      </div>

      <div>
        <Label htmlFor="source-url">{t("sources.form.url")}</Label>
        <Input
          id="source-url"
          type="url"
          required
          readOnly={lockUrl}
          value={values.url}
          onChange={(e) => onChange({ url: e.target.value })}
          className={cn("mt-1 font-mono text-xs", lockUrl && "bg-muted/40 text-muted-foreground")}
        />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label htmlFor="source-type">{t("sources.form.sourceType")}</Label>
          <NativeSelect
            id="source-type"
            value={values.sourceType}
            onChange={(e) => onChange({ sourceType: e.target.value as SourceType })}
            className="mt-1"
          >
            {SOURCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(SOURCE_TYPE_LABEL_KEYS[type])}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div>
          <Label htmlFor="source-interval">{t("sources.form.interval")}</Label>
          <Input
            id="source-interval"
            type="number"
            min={1}
            max={1440}
            value={values.intervalMinutes}
            onChange={(e) => onChange({ intervalMinutes: e.target.value })}
            className="mt-1"
            disabled={values.collectionMethod === "MANUAL_IMPORT"}
          />
        </div>
        <div>
          <Label htmlFor="source-reliability">{t("sources.form.reliability")}</Label>
          <Input
            id="source-reliability"
            type="number"
            step="0.05"
            min={0}
            max={1}
            value={values.reliability}
            onChange={(e) => onChange({ reliability: e.target.value })}
            className="mt-1"
          />
        </div>
      </div>

      {showAdvanced ? (
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/40 p-3">
          <div>
            <Label htmlFor="source-platform">{t("sources.form.platform")}</Label>
            <NativeSelect
              id="source-platform"
              value={values.platform}
              onChange={(e) => onChange({ platform: e.target.value as SourcePlatform })}
              className="mt-1"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {tx(`common.platforms.${p}`, p)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="source-method">{t("sources.form.collectionMethod")}</Label>
            <NativeSelect
              id="source-method"
              value={values.collectionMethod}
              onChange={(e) =>
                onChange({ collectionMethod: e.target.value as CollectionMethod })
              }
              className="mt-1"
            >
              {COLLECTION_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(METHOD_LABEL_KEYS[m])}
                </option>
              ))}
            </NativeSelect>
          </div>
          <p className="col-span-2 text-[11px] text-muted-foreground">
            {t(METHOD_HINT_KEYS[values.collectionMethod])}
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------- add (discover)

type AddStep = "discover" | "configure";

export function AddSourceModal({
  open,
  onClose,
  projectId,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
}) {
  const t = useTranslations();
  const discover = useDiscoverSource();
  const createSource = useCreateSource();

  const [step, setStep] = useState<AddStep>("discover");
  const [inputUrl, setInputUrl] = useState("");
  const [result, setResult] = useState<SourceDiscoverResponse | null>(null);
  const [chosen, setChosen] = useState<DiscoveredSourceCandidate | null>(null);
  const [values, setValues] = useState<SourceFormValues>(EMPTY_FORM);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [scopeToProject, setScopeToProject] = useState(false);

  const reset = () => {
    setStep("discover");
    setInputUrl("");
    setResult(null);
    setChosen(null);
    setValues(EMPTY_FORM);
    setShowAdvanced(false);
    setScopeToProject(false);
    discover.reset();
    createSource.reset();
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleDiscover = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputUrl.trim();
    if (!trimmed) {
      return;
    }
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    setInputUrl(url);
    setResult(null);
    const res = await discover.mutateAsync(url);
    setResult(res);
  };

  const chooseCandidate = (candidate: DiscoveredSourceCandidate) => {
    setChosen(candidate);
    setValues(formFromCandidate(candidate));
    setShowAdvanced(false);
    setStep("configure");
  };

  const enterManually = () => {
    setChosen(null);
    setValues({ ...EMPTY_FORM, url: inputUrl.trim() });
    setShowAdvanced(true);
    setStep("configure");
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await createSource.mutateAsync({
      project_id: scopeToProject && projectId ? projectId : null,
      name: values.name.trim(),
      url: values.url.trim(),
      platform: values.platform,
      source_type: values.sourceType,
      collection_method: values.collectionMethod,
      polling_interval_sec: intervalSeconds(values),
      reliability_score: reliabilityValue(values),
    });
    close();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={
        step === "discover" ? t("sources.add.titleDiscover") : t("sources.add.titleConfigure")
      }
      description={
        step === "discover"
          ? t("sources.add.descriptionDiscover")
          : t("sources.add.descriptionConfigure")
      }
    >
      {step === "discover" ? (
        <div className="space-y-4">
          <form onSubmit={handleDiscover} className="flex gap-2">
            <Input
              autoFocus
              required
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder={t("sources.add.urlPlaceholder")}
              className="flex-1"
            />
            <Button type="submit" disabled={discover.isPending}>
              {discover.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {discover.isPending ? t("sources.add.detecting") : t("sources.add.detect")}
            </Button>
          </form>

          <ErrorBanner error={discover.error} />

          {discover.isPending ? (
            <p className="text-xs text-muted-foreground">
              {t("sources.add.detectingHint")}
            </p>
          ) : null}

          {result ? (
            <DiscoveryResults result={result} onChoose={chooseCandidate} />
          ) : null}

          <div className="flex items-center justify-between border-t border-border pt-3">
            <button
              type="button"
              onClick={enterManually}
              className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              {t("sources.add.skipDetection")}
            </button>
            <Button type="button" variant="outline" onClick={close}>
              {t("common.actions.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="space-y-4">
          <ErrorBanner error={createSource.error} />

          {chosen ? <CandidateSummary candidate={chosen} /> : null}

          <SourceFields
            values={values}
            onChange={(patch) => setValues((prev) => ({ ...prev, ...patch }))}
            showAdvanced={showAdvanced}
            lockUrl={Boolean(chosen) && !showAdvanced}
          />

          {chosen ? (
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              {showAdvanced ? t("sources.form.hideAdvanced") : t("sources.form.showAdvanced")}
            </button>
          ) : null}

          {projectId ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={scopeToProject}
                onChange={(e) => setScopeToProject(e.target.checked)}
                className="rounded border-border"
              />
              {t("sources.form.scopeToProject")}
            </label>
          ) : null}

          <div className="flex justify-between gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setStep("discover")}>
              <ArrowLeft className="h-4 w-4" />
              {t("common.actions.back")}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={close}>
                {t("common.actions.cancel")}
              </Button>
              <Button type="submit" disabled={createSource.isPending}>
                {createSource.isPending ? t("common.actions.saving") : t("sources.add.submit")}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}

function kindIcon(kind: DiscoveredSourceCandidate["kind"]): ReactNode {
  if (kind === "SOCIAL") {
    return <Users className="h-4 w-4" />;
  }
  if (kind === "SITEMAP") {
    return <MapIcon className="h-4 w-4" />;
  }
  return <Rss className="h-4 w-4" />;
}

function kindLabel(kind: DiscoveredSourceCandidate["kind"], t: TFunction): string {
  switch (kind) {
    case "SOCIAL":
      return t("sources.discovery.kindSocial");
    case "SITEMAP":
      return t("sources.discovery.kindSitemap");
    case "JSON_API":
      return t("sources.discovery.kindJsonApi");
    default:
      return t("sources.discovery.kindFeed", { kind });
  }
}

function DiscoveryResults({
  result,
  onChoose,
}: {
  result: SourceDiscoverResponse;
  onChoose: (candidate: DiscoveredSourceCandidate) => void;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="space-y-3">
      {result.site_name ? (
        <div className="text-xs text-muted-foreground">
          {t("sources.discovery.resultsFor")}{" "}
          <span className="font-medium text-foreground">{result.site_name}</span>
          {result.candidates.length > 1
            ? t("sources.discovery.optionsCount", { count: result.candidates.length })
            : ""}
        </div>
      ) : null}

      {result.notes.map((note) => (
        <div
          key={note}
          className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
        >
          {note}
        </div>
      ))}

      <div className="space-y-2">
        {result.candidates.map((c, idx) => (
          <button
            key={c.url}
            type="button"
            onClick={() => onChoose(c)}
            className={cn(
              "group w-full cursor-pointer rounded-lg border p-3 text-left transition hover:border-sky-400 hover:bg-sky-50/40 dark:hover:border-sky-500/60 dark:hover:bg-sky-500/10",
              idx === 0 ? "border-sky-300 dark:border-sky-500/40" : "border-border"
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-muted-foreground">{kindIcon(c.kind)}</span>
                  <span className="font-medium text-foreground">{c.suggested_name}</span>
                  <Badge variant={c.kind === "SOCIAL" ? "warning" : "info"}>
                    {kindLabel(c.kind, t)}
                  </Badge>
                  {idx === 0 && c.auto_collect ? (
                    <Badge variant="success">{t("sources.discovery.recommended")}</Badge>
                  ) : null}
                  {c.already_added ? <Badge variant="neutral">{t("sources.discovery.alreadyAdded")}</Badge> : null}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                  {c.url}
                </div>
                {c.auto_collect ? (
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {t("sources.discovery.stats", {
                      count: c.item_count,
                      latest: formatDateTime(c.latest_published_at),
                      minutes: Math.round(c.polling_interval_sec / 60),
                    })}
                  </div>
                ) : null}
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
            </div>

            {c.preview.length > 0 ? (
              <ul className="mt-2 space-y-0.5 border-t border-border pt-2">
                {c.preview.slice(0, 3).map((p) => (
                  <li key={p.url} className="flex gap-2 text-[11px] text-muted-foreground">
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {p.published_at
                        ? new Date(p.published_at).toLocaleTimeString(INTL_LOCALE[locale], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "--:--"}
                    </span>
                    <span className="truncate">{p.title}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {c.warnings.map((w) => (
              <div
                key={w}
                className="mt-2 flex gap-1.5 rounded bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </button>
        ))}
      </div>
    </div>
  );
}

function CandidateSummary({ candidate }: { candidate: DiscoveredSourceCandidate }) {
  const t = useTranslations();
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2 text-xs",
        candidate.auto_collect
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
          : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
      )}
    >
      <div className="flex items-center gap-1.5 font-medium">
        {candidate.auto_collect ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5" />
        )}
        {candidate.auto_collect
          ? t("sources.discovery.autoCollect", { kind: kindLabel(candidate.kind, t) })
          : t("sources.discovery.manualImport")}
      </div>
      {candidate.preview[0] ? (
        <a
          href={candidate.preview[0].url}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex items-center gap-1 text-[11px] underline-offset-2 hover:underline"
        >
          {t("sources.discovery.latest", { title: candidate.preview[0].title })}
          <ExternalLink className="h-3 w-3" />
        </a>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------------ edit

export function EditSourceModal({
  source,
  onClose,
}: {
  source: NewsSourceRead | null;
  onClose: () => void;
}) {
  const t = useTranslations();
  return (
    <Modal
      open={Boolean(source)}
      onClose={onClose}
      title={
        source
          ? t("sources.edit.title", { name: source.name })
          : t("sources.edit.titleFallback")
      }
      description={t("sources.edit.description")}
    >
      {source ? <EditSourceForm key={source.id} source={source} onClose={onClose} /> : null}
    </Modal>
  );
}

function EditSourceForm({
  source,
  onClose,
}: {
  source: NewsSourceRead;
  onClose: () => void;
}) {
  const t = useTranslations();
  const updateSource = useUpdateSource();
  const [values, setValues] = useState<SourceFormValues>(() => formFromSource(source));
  const initial = formFromSource(source);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload: NewsSourceUpdate = {};
    if (values.name.trim() !== initial.name) payload.name = values.name.trim();
    if (values.url.trim() !== initial.url) payload.url = values.url.trim();
    if (values.platform !== initial.platform) payload.platform = values.platform;
    if (values.sourceType !== initial.sourceType) payload.source_type = values.sourceType;
    if (values.collectionMethod !== initial.collectionMethod) {
      payload.collection_method = values.collectionMethod;
    }
    if (intervalSeconds(values) !== source.polling_interval_sec) {
      payload.polling_interval_sec = intervalSeconds(values);
    }
    if (reliabilityValue(values) !== Number(source.reliability_score)) {
      payload.reliability_score = reliabilityValue(values);
    }
    // A source that was failing gets a fresh start when its URL or method is fixed.
    if (
      (payload.url || payload.collection_method) &&
      source.access_status !== "ACTIVE" &&
      (payload.collection_method ?? source.collection_method) !== "MANUAL_IMPORT"
    ) {
      payload.access_status = "ACTIVE";
    }
    if (Object.keys(payload).length > 0) {
      await updateSource.mutateAsync({ sourceId: source.id, payload });
    }
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ErrorBanner error={updateSource.error} />
      <SourceFields
        values={values}
        onChange={(patch) => setValues((prev) => ({ ...prev, ...patch }))}
        showAdvanced
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common.actions.cancel")}
        </Button>
        <Button type="submit" disabled={updateSource.isPending}>
          {updateSource.isPending ? t("common.actions.saving") : t("common.actions.saveChanges")}
        </Button>
      </div>
    </form>
  );
}
