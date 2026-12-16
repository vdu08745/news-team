"use client";

import {
  Check,
  Edit3,
  FolderKanban,
  Plus,
  Trash2,
  Tv,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorBanner } from "@/components/shared/error-banner";
import { TableSkeleton } from "@/components/shared/loading-skeleton";
import { Pagination } from "@/components/shared/pagination";
import {
  ActiveBadge,
  PlatformBadge,
  RoleBadge,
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
  useAssignProjectMember,
  useCreateChannel,
  useCreateProject,
  useProjectChannels,
  useProjectMembers,
  useProjectsList,
  useRemoveProjectMember,
  useUpdateChannel,
  useUpdateProject,
} from "@/features/projects/hooks";
import { useUsersList } from "@/features/settings/hooks";
import { useActiveProject, usePermissions } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { PERMISSIONS, ROLE_NAMES } from "@/lib/rbac";
import { formatDateTime, slugify } from "@/lib/utils";
import type {
  AspectRatio,
  ChannelPlatform,
  ChannelRead,
  ProjectRead,
} from "@/types/api";

const PLATFORMS: ChannelPlatform[] = [
  "YOUTUBE",
  "TIKTOK",
  "FACEBOOK",
  "INSTAGRAM",
  "GENERIC",
];

const ASPECT_RATIOS: AspectRatio[] = ["9:16", "16:9", "1:1"];

export function ProjectsWorkspace() {
  const { activeProjectId, setActiveProjectId } = useActiveProject();
  const { can } = usePermissions();
  const t = useTranslations();

  const [page, setPage] = useState(1);
  const projectsQuery = useProjectsList(page, 10);
  const projects = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items]
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    activeProjectId
  );

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(activeProjectId ?? projects[0].id);
    }
  }, [selectedProjectId, activeProjectId, projects]);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) ?? null;

  const [detailTab, setDetailTab] = useState<"channels" | "members">("channels");
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRead | null>(
    null
  );

  const canCreateProject = can(PERMISSIONS.PROJECTS_WRITE);
  const canEditSelectedProject = can(PERMISSIONS.PROJECTS_WRITE);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("projects.page.title")}
          </h1>
        </div>

        {canCreateProject ? (
          <Button onClick={() => setCreateProjectOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("projects.page.newProject")}
          </Button>
        ) : null}
      </div>

      {projectsQuery.error ? (
        <ErrorBanner
          error={projectsQuery.error}
          title={t("projects.page.loadError")}
        />
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-primary" />
              {t("projects.list.title")}
            </CardTitle>
            <CardDescription>
              {t("projects.list.description")}
            </CardDescription>
          </CardHeader>

          {projectsQuery.isLoading ? (
            <TableSkeleton rows={4} />
          ) : projects.length === 0 ? (
            <CardContent>
              <EmptyState
                icon={<FolderKanban className="h-5 w-5" />}
                title={t("projects.list.emptyTitle")}
                description={t("projects.list.emptyDescription")}
                action={
                  canCreateProject ? (
                    <Button
                      size="sm"
                      onClick={() => setCreateProjectOpen(true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t("projects.list.createProject")}
                    </Button>
                  ) : undefined
                }
              />
            </CardContent>
          ) : (
            <>
              <div className="divide-y divide-border">
                {projects.map((project) => {
                  const isSelected = project.id === selectedProjectId;
                  const isActiveWorkspace = project.id === activeProjectId;
                  return (
                    <div
                      key={project.id}
                      onClick={() => setSelectedProjectId(project.id)}
                      className={`cursor-pointer px-5 py-4 transition-colors ${
                        isSelected ? "bg-muted" : "hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {project.name}
                            </span>
                            <ActiveBadge active={project.is_active} />
                            {isActiveWorkspace ? (
                              <Badge variant="purple">
                                {t("projects.list.currentContext")}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            /{project.slug} ·{" "}
                            {t("projects.list.language", {
                              language: project.default_language,
                            })}
                          </p>
                          {project.description ? (
                            <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                              {project.description}
                            </p>
                          ) : null}
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!isActiveWorkspace ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setActiveProjectId(project.id)}
                              title={t("projects.list.switchContext")}
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t("common.actions.use")}
                            </Button>
                          ) : null}
                          {canEditSelectedProject ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingProject(project)}
                              title={t("projects.list.editProject")}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {projectsQuery.data ? (
                <Pagination
                  page={projectsQuery.data.page}
                  pageSize={projectsQuery.data.page_size}
                  total={projectsQuery.data.total}
                  hasNext={projectsQuery.data.has_next}
                  onPageChange={setPage}
                />
              ) : null}
            </>
          )}
        </Card>

        <div className="xl:col-span-7">
          {!selectedProject ? (
            <EmptyState
              icon={<Tv className="h-5 w-5" />}
              title={t("projects.detail.selectTitle")}
              description={t("projects.detail.selectDescription")}
            />
          ) : (
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>{selectedProject.name}</CardTitle>
                  <CardDescription>
                    {t("projects.detail.meta", {
                      slug: selectedProject.slug,
                      date: formatDateTime(selectedProject.created_at),
                    })}
                  </CardDescription>
                </div>

                <div className="inline-flex rounded-lg border border-border bg-muted p-1">
                  <button
                    type="button"
                    onClick={() => setDetailTab("channels")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      detailTab === "channels"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Tv className="h-3.5 w-3.5" />
                    {t("projects.detail.tabs.channels")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("members")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      detailTab === "members"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    {t("projects.detail.tabs.members")}
                  </button>
                </div>
              </CardHeader>

              <CardContent>
                {detailTab === "channels" ? (
                  <ProjectChannelsPanel projectId={selectedProject.id} />
                ) : (
                  <ProjectMembersPanel projectId={selectedProject.id} />
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={(created) => {
          setSelectedProjectId(created.id);
          setActiveProjectId(created.id);
        }}
      />

      {editingProject ? (
        <EditProjectModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
        />
      ) : null}
    </div>
  );
}

function ProjectChannelsPanel({ projectId }: { projectId: string }) {
  const { can } = usePermissions();
  const channelsQuery = useProjectChannels(projectId);
  const t = useTranslations();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<ChannelRead | null>(
    null
  );

  const canWrite = can(PERMISSIONS.CHANNELS_WRITE);
  const channels = channelsQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {t("projects.channels.intro")}
        </p>
        {canWrite ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            {t("projects.channels.add")}
          </Button>
        ) : null}
      </div>

      {channelsQuery.error ? (
        <ErrorBanner
          error={channelsQuery.error}
          title={t("projects.channels.loadError")}
        />
      ) : null}

      {channelsQuery.isLoading ? (
        <TableSkeleton rows={3} />
      ) : channels.length === 0 ? (
        <EmptyState
          icon={<Tv className="h-5 w-5" />}
          title={t("projects.channels.emptyTitle")}
          description={t("projects.channels.emptyDescription")}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
              <TableRow>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.channels.table.channel")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("common.labels.platform")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.channels.table.aspect")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.channels.table.duration")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("common.labels.status")}
                </TableHead>
                {canWrite ? (
                  <TableHead className="px-4 py-2.5 text-right font-medium">
                    {t("common.labels.actions")}
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {channels.map((channel) => (
                <TableRow key={channel.id} className="hover:bg-muted/50">
                  <TableCell className="whitespace-normal px-4 py-3 font-medium text-foreground">
                    {channel.name}
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3">
                    <PlatformBadge platform={channel.platform} />
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3 font-mono text-xs text-muted-foreground">
                    {channel.default_aspect_ratio}
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                    {t("projects.channels.durationValue", {
                      seconds: channel.default_duration_sec,
                    })}
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3">
                    <ActiveBadge active={channel.is_active} />
                  </TableCell>
                  {canWrite ? (
                    <TableCell className="whitespace-normal px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingChannel(channel)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {t("common.actions.edit")}
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ChannelFormModal
        open={createOpen}
        projectId={projectId}
        onClose={() => setCreateOpen(false)}
      />

      {editingChannel ? (
        <ChannelFormModal
          open
          projectId={projectId}
          channel={editingChannel}
          onClose={() => setEditingChannel(null)}
        />
      ) : null}
    </div>
  );
}

function ProjectMembersPanel({ projectId }: { projectId: string }) {
  const { can } = usePermissions();
  const membersQuery = useProjectMembers(projectId);
  const t = useTranslations();
  const removeMemberMutation = useRemoveProjectMember(projectId);
  const [assignOpen, setAssignOpen] = useState(false);

  const canManage = can(PERMISSIONS.PROJECTS_MANAGE_MEMBERS);
  const members = membersQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {t("projects.members.intro")}
        </p>
        {canManage ? (
          <Button size="sm" onClick={() => setAssignOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" />
            {t("projects.members.assign")}
          </Button>
        ) : null}
      </div>

      {membersQuery.error ? (
        <ErrorBanner
          error={membersQuery.error}
          title={t("projects.members.loadError")}
        />
      ) : null}
      {removeMemberMutation.error ? (
        <ErrorBanner
          error={removeMemberMutation.error}
          title={t("projects.members.removeError")}
        />
      ) : null}

      {membersQuery.isLoading ? (
        <TableSkeleton rows={3} />
      ) : members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={t("projects.members.emptyTitle")}
          description={t("projects.members.emptyDescription")}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
              <TableRow>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.members.table.member")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.members.table.role")}
                </TableHead>
                <TableHead className="px-4 py-2.5 font-medium">
                  {t("projects.members.table.assigned")}
                </TableHead>
                {canManage ? (
                  <TableHead className="px-4 py-2.5 text-right font-medium">
                    {t("projects.members.table.remove")}
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => (
                <TableRow key={member.id} className="hover:bg-muted/50">
                  <TableCell className="whitespace-normal px-4 py-3">
                    <p className="font-medium text-foreground">
                      {member.user_full_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {member.user_email}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3">
                    <RoleBadge role={member.role_name} />
                  </TableCell>
                  <TableCell className="whitespace-normal px-4 py-3 text-xs text-muted-foreground">
                    {formatDateTime(member.created_at)}
                  </TableCell>
                  {canManage ? (
                    <TableCell className="whitespace-normal px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={removeMemberMutation.isPending}
                        onClick={() => removeMemberMutation.mutate(member.id)}
                        title={t("projects.members.removeTitle")}
                        aria-label={t("projects.members.removeTitle")}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <AssignMemberModal
        open={assignOpen}
        projectId={projectId}
        onClose={() => setAssignOpen(false)}
      />
    </div>
  );
}

function CreateProjectModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (project: ProjectRead) => void;
}) {
  const createMutation = useCreateProject();
  const t = useTranslations();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [language, setLanguage] = useState("en");
  const [description, setDescription] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const created = await createMutation.mutateAsync({
        name: name.trim(),
        slug: slug.trim(),
        default_language: language.trim() || "en",
        description: description.trim() || null,
      });
      setName("");
      setSlug("");
      setSlugTouched(false);
      setDescription("");
      onCreated(created);
      onClose();
    } catch {
      // Handled by createMutation.error
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("projects.projectForm.createTitle")}
      description={t("projects.projectForm.createDescription")}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {createMutation.error ? (
          <ErrorBanner
            error={createMutation.error}
            title={t("projects.projectForm.createError")}
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="project-name">{t("projects.projectForm.name")}</Label>
          <Input
            id="project-name"
            required
            placeholder={t("projects.projectForm.namePlaceholder")}
            value={name}
            onChange={(e) => {
              const nextName = e.target.value;
              setName(nextName);
              if (!slugTouched) {
                setSlug(slugify(nextName));
              }
            }}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="project-slug">{t("projects.projectForm.slug")}</Label>
            <Input
              id="project-slug"
              required
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
              placeholder="tech-daily"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-lang">
              {t("projects.projectForm.defaultLanguage")}
            </Label>
            <Input
              id="project-lang"
              required
              minLength={2}
              maxLength={16}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="project-desc">
            {t("projects.projectForm.description")}
          </Label>
          <Input
            id="project-desc"
            placeholder={t("projects.projectForm.descriptionPlaceholder")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending
              ? t("common.actions.creating")
              : t("projects.projectForm.submitCreate")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function EditProjectModal({
  project,
  onClose,
}: {
  project: ProjectRead;
  onClose: () => void;
}) {
  const updateMutation = useUpdateProject(project.id);
  const t = useTranslations();
  const [name, setName] = useState(project.name);
  const [language, setLanguage] = useState(project.default_language);
  const [description, setDescription] = useState(project.description ?? "");
  const [isActive, setIsActive] = useState(project.is_active);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await updateMutation.mutateAsync({
        name: name.trim(),
        default_language: language.trim(),
        description: description.trim() || null,
        is_active: isActive,
      });
      onClose();
    } catch {
      // Handled by updateMutation.error
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("projects.projectForm.editTitle", { name: project.name })}
      description={t("projects.projectForm.slugDescription", {
        slug: project.slug,
      })}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {updateMutation.error ? (
          <ErrorBanner
            error={updateMutation.error}
            title={t("projects.projectForm.updateError")}
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-name">{t("common.labels.name")}</Label>
          <Input
            id="edit-project-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-lang">
            {t("projects.projectForm.defaultLanguage")}
          </Label>
          <Input
            id="edit-project-lang"
            required
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-desc">
            {t("projects.projectForm.description")}
          </Label>
          <Input
            id="edit-project-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground/90">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-border text-primary"
          />
          {t("projects.projectForm.isActive")}
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button type="submit" disabled={updateMutation.isPending}>
            {updateMutation.isPending
              ? t("common.actions.saving")
              : t("common.actions.saveChanges")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ChannelFormModal({
  open,
  projectId,
  channel,
  onClose,
}: {
  open: boolean;
  projectId: string;
  channel?: ChannelRead;
  onClose: () => void;
}) {
  const createMutation = useCreateChannel(projectId);
  const updateMutation = useUpdateChannel(projectId);
  const { t, tx } = useI18n();
  const isEditing = Boolean(channel);

  const [name, setName] = useState(channel?.name ?? "");
  const [platform, setPlatform] = useState<ChannelPlatform>(
    channel?.platform ?? "YOUTUBE"
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    channel?.default_aspect_ratio ?? "9:16"
  );
  const [durationSec, setDurationSec] = useState(
    String(channel?.default_duration_sec ?? 60)
  );
  const [isActive, setIsActive] = useState(channel?.is_active ?? true);

  const activeError = createMutation.error ?? updateMutation.error;
  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsedDuration = Number.parseInt(durationSec, 10) || 60;
    try {
      if (channel) {
        await updateMutation.mutateAsync({
          channelId: channel.id,
          payload: {
            name: name.trim(),
            platform,
            default_aspect_ratio: aspectRatio,
            default_duration_sec: parsedDuration,
            is_active: isActive,
          },
        });
      } else {
        await createMutation.mutateAsync({
          name: name.trim(),
          platform,
          default_aspect_ratio: aspectRatio,
          default_duration_sec: parsedDuration,
        });
        setName("");
      }
      onClose();
    } catch {
      // Error surfaced via ErrorBanner
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? t("projects.channelForm.editTitle", { name: channel?.name ?? "" })
          : t("projects.channelForm.createTitle")
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {activeError ? (
          <ErrorBanner
            error={activeError}
            title={t("projects.channelForm.error")}
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="channel-name">{t("projects.channelForm.name")}</Label>
          <Input
            id="channel-name"
            required
            placeholder={t("projects.channelForm.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="channel-platform">
              {t("common.labels.platform")}
            </Label>
            <NativeSelect
              id="channel-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as ChannelPlatform)}
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {tx(`common.platforms.${p}`, p)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-ratio">
              {t("projects.channelForm.aspectRatio")}
            </Label>
            <NativeSelect
              id="channel-ratio"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
            >
              {ASPECT_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-duration">
              {t("projects.channelForm.duration")}
            </Label>
            <Input
              id="channel-duration"
              type="number"
              min={5}
              max={7200}
              required
              value={durationSec}
              onChange={(e) => setDurationSec(e.target.value)}
            />
          </div>
        </div>

        {isEditing ? (
          <label className="flex items-center gap-2 text-sm text-foreground/90">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary"
            />
            {t("projects.channelForm.isActive")}
          </label>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending
              ? t("common.actions.saving")
              : isEditing
                ? t("common.actions.saveChanges")
                : t("projects.channelForm.submitCreate")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AssignMemberModal({
  open,
  projectId,
  onClose,
}: {
  open: boolean;
  projectId: string;
  onClose: () => void;
}) {
  const { can } = usePermissions();
  const canReadUsers = can(PERMISSIONS.USERS_READ);
  const usersQuery = useUsersList({
    page: 1,
    pageSize: 100,
    is_active: true,
    enabled: open && canReadUsers,
  });
  const assignMutation = useAssignProjectMember(projectId);
  const { t, tx } = useI18n();

  const [userId, setUserId] = useState("");
  const [roleName, setRoleName] = useState<string>("WRITER");

  const users = useMemo(
    () => usersQuery.data?.items ?? [],
    [usersQuery.data?.items]
  );

  useEffect(() => {
    if (open && !userId && users.length > 0) {
      setUserId(users[0].id);
    }
  }, [open, userId, users]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await assignMutation.mutateAsync({
        user_id: userId.trim(),
        role_name: roleName,
      });
      onClose();
    } catch {
      // Handled by assignMutation.error
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("projects.memberForm.title")}
      description={t("projects.memberForm.description")}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {assignMutation.error ? (
          <ErrorBanner
            error={assignMutation.error}
            title={t("projects.memberForm.error")}
          />
        ) : null}

        {canReadUsers && users.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="member-user-select">
              {t("projects.memberForm.user")}
            </Label>
            <NativeSelect
              id="member-user-select"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              required
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.email})
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="member-user-id">
              {t("projects.memberForm.userId")}
            </Label>
            <Input
              id="member-user-id"
              required
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="member-role">{t("projects.memberForm.role")}</Label>
          <NativeSelect
            id="member-role"
            value={roleName}
            onChange={(e) => setRoleName(e.target.value)}
          >
            {ROLE_NAMES.map((role) => (
              <option key={role} value={role}>
                {tx(`common.roles.${role}`, role)}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            {t("common.actions.cancel")}
          </Button>
          <Button type="submit" disabled={assignMutation.isPending}>
            {assignMutation.isPending
              ? t("projects.memberForm.assigning")
              : t("projects.memberForm.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
