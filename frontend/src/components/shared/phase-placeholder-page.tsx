"use client";

import Link from "next/link";
import { ArrowRight, Lock, Sparkles } from "lucide-react";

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

export function PhasePreviewPage({
  title,
  phase,
  description,
  requiredPermissions,
  plannedEndpoints,
  deliverables,
}: {
  title: string;
  phase: 2 | 3 | 4 | 5;
  description: string;
  requiredPermissions: readonly PermissionCode[];
  plannedEndpoints: readonly string[];
  deliverables: readonly string[];
}) {
  const { activeProject } = useActiveProject();
  const { canAny } = usePermissions();
  const allowed = canAny(requiredPermissions);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {title}
            </h1>
            <Badge variant="purple">Phase {phase} Roadmap</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
        <Link href="/projects">
          <Button variant="outline" size="sm">
            Manage Projects &amp; Channels
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      {!allowed ? (
        <Card className="border-amber-200 bg-amber-50/70">
          <CardContent className="flex items-start gap-3 py-4">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="text-xs text-amber-900">
              <p className="font-semibold">Limited RBAC Access</p>
              <p className="mt-0.5">
                Your active role{activeProject ? ` in ${activeProject.name}` : ""}{" "}
                does not include{" "}
                <span className="font-mono">
                  {requiredPermissions.join(", ")}
                </span>
                . Backend RBAC will guard these endpoints once enabled.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Planned Capabilities
            </CardTitle>
            <CardDescription>
              Aligned with Phase {phase} deliverables in docs/ROADMAP.md
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {deliverables.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Backend API Contract</CardTitle>
            <CardDescription>
              Scheduled endpoints under /api/v1 (Phase {phase})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              {plannedEndpoints.map((ep) => (
                <div
                  key={ep}
                  className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
                >
                  {ep}
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Active project context:{" "}
              <strong className="text-slate-800">
                {activeProject ? `${activeProject.name} (${activeProject.slug})` : "None selected"}
              </strong>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
