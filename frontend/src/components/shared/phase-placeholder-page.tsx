"use client";

import Link from "next/link";
import { ArrowRight, Lock, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";

import type { PermissionCode } from "@/lib/rbac";

export type PhasePageId =
  | "research"
  | "scripts"
  | "voices"
  | "videos"
  | "reviews"
  | "publishing";

const DELIVERABLE_KEYS = ["d1", "d2", "d3"] as const;

export function PhasePreviewPage({
  page,
  phase,
  requiredPermissions,
  plannedEndpoints,
}: {
  page: PhasePageId;
  phase: 2 | 3 | 4 | 5;
  requiredPermissions: readonly PermissionCode[];
  /** Raw API paths, shown as-is. */
  plannedEndpoints: readonly string[];
}) {
  const t = useTranslations();
  const { activeProject } = useActiveProject();
  const { canAny } = usePermissions();
  const allowed = canAny(requiredPermissions);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              {t(`nav.items.${page}.label`)}
            </h1>
            <Badge variant="purple">{t("phases.shared.roadmapBadge", { phase })}</Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t(`phases.${page}.description`)}
          </p>
        </div>
        <Link href="/projects">
          <Button variant="outline" size="sm">
            {t("phases.shared.manageProjects")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      {!allowed ? (
        <Card className="border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10">
          <CardContent className="flex items-start gap-3 py-4">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold">{t("phases.shared.limitedAccessTitle")}</p>
              <p className="mt-0.5">
                {activeProject
                  ? t("phases.shared.limitedAccessBodyProject", {
                      project: activeProject.name,
                      permissions: requiredPermissions.join(", "),
                    })
                  : t("phases.shared.limitedAccessBody", {
                      permissions: requiredPermissions.join(", "),
                    })}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              {t("phases.shared.plannedCapabilities")}
            </CardTitle>
            <CardDescription>
              {t("phases.shared.plannedCapabilitiesDescription", { phase })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm text-foreground/90">
              {DELIVERABLE_KEYS.map((key) => (
                <li key={key} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{t(`phases.${page}.deliverables.${key}`)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("phases.shared.apiContract")}</CardTitle>
            <CardDescription>
              {t("phases.shared.apiContractDescription", { phase })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              {plannedEndpoints.map((ep) => (
                <div
                  key={ep}
                  className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground"
                >
                  {ep}
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("phases.shared.activeProject")}{" "}
              <strong className="text-foreground">
                {activeProject ? `${activeProject.name} (${activeProject.slug})` : t("phases.shared.noneSelected")}
              </strong>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
