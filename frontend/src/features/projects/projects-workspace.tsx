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
            Projects &amp; Channels
          </h1>
        </div>

        {canCreateProject ? (
          <Button onClick={() => setCreateProjectOpen(true)}>
            <Plus className="h-4 w-4" />
            New Project
          </Button>
        ) : null}
      </div>

      {projectsQuery.error ? (
        <ErrorBanner
          error={projectsQuery.error}
          title="Could not load projects"
        />
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-primary" />
              Newsroom Projects
            </CardTitle>
            <CardDescription>
              Select a project to inspect channels and team members.
            </CardDescription>
          </CardHeader>

          {projectsQuery.isLoading ? (
            <TableSkeleton rows={4} />
          ) : projects.length === 0 ? (
            <CardContent>
              <EmptyState
                icon={<FolderKanban className="h-5 w-5" />}
                title="No projects yet"
                description="Create your first newsroom project to organize channels, sources, and production teams."
                action={
                  canCreateProject ? (
                    <Button
                      size="sm"
                      onClick={() => setCreateProjectOpen(true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create Project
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
                              <Badge variant="purple">Current Context</Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            /{project.slug} · lang: {project.default_language}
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
                              title="Switch global project context"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Use
                            </Button>
                          ) : null}
                          {canEditSelectedProject ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingProject(project)}
                              title="Edit project"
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
              title="Select a project"
              description="Choose a project from the list to manage its output channels and assigned team members."
            />
          ) : (
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>{selectedProject.name}</CardTitle>
                  <CardDescription>
                    Slug: {selectedProject.slug} · Created{" "}
                    {formatDateTime(selectedProject.created_at)}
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
                    Channels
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
                    Members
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
          Output channels define platform target, aspect ratio, and default
          duration.
        </p>
        {canWrite ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Channel
          </Button>
        ) : null}
      </div>

      {channelsQuery.error ? (
        <ErrorBanner
          error={channelsQuery.error}
          title="Could not load channels"
        />
      ) : null}

      {channelsQuery.isLoading ? (
        <TableSkeleton rows={3} />
      ) : channels.length === 0 ? (
        <EmptyState
          icon={<Tv className="h-5 w-5" />}
          title="No channels configured"
          description="Add a YouTube, TikTok, Facebook, Instagram, or generic output channel for this project."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
              <TableRow>
                <TableHead className="px-4 py-2.5 font-medium">Channel</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Platform</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Aspect</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Duration</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Status</TableHead>
                {canWrite ? (
                  <TableHead className="px-4 py-2.5 text-right font-medium">
                    Actions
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
                    {channel.default_duration_sec}s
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
                        Edit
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
  const removeMemberMutation = useRemoveProjectMember(projectId);
  const [assignOpen, setAssignOpen] = useState(false);

  const canManage = can(PERMISSIONS.PROJECTS_MANAGE_MEMBERS);
  const members = membersQuery.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Assign newsroom roles scoped specifically to this project.
        </p>
        {canManage ? (
          <Button size="sm" onClick={() => setAssignOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" />
            Assign Member
          </Button>
        ) : null}
      </div>

      {membersQuery.error ? (
        <ErrorBanner
          error={membersQuery.error}
          title="Could not load members"
        />
      ) : null}
      {removeMemberMutation.error ? (
        <ErrorBanner
          error={removeMemberMutation.error}
          title="Could not remove member"
        />
      ) : null}

      {membersQuery.isLoading ? (
        <TableSkeleton rows={3} />
      ) : members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No project members assigned"
          description="Assign researchers, writers, editors, reviewers, or publishers to collaborate on this project."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
              <TableRow>
                <TableHead className="px-4 py-2.5 font-medium">Member</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Role</TableHead>
                <TableHead className="px-4 py-2.5 font-medium">Assigned</TableHead>
                {canManage ? (
                  <TableHead className="px-4 py-2.5 text-right font-medium">
                    Remove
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
                        title="Remove member assignment"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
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
      title="Create Newsroom Project"
      description="Projects isolate channels, workflows, and team RBAC permissions."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {createMutation.error ? (
          <ErrorBanner
            error={createMutation.error}
            title="Could not create project"
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="project-name">Project Name</Label>
          <Input
            id="project-name"
            required
            placeholder="Tech Daily"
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
            <Label htmlFor="project-slug">Slug</Label>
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
            <Label htmlFor="project-lang">Default Language</Label>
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
          <Label htmlFor="project-desc">Description</Label>
          <Input
            id="project-desc"
            placeholder="Daily AI and software engineering coverage"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Creating..." : "Create Project"}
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
      title={`Edit ${project.name}`}
      description={`Slug: ${project.slug}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {updateMutation.error ? (
          <ErrorBanner
            error={updateMutation.error}
            title="Could not update project"
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-name">Name</Label>
          <Input
            id="edit-project-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-lang">Default Language</Label>
          <Input
            id="edit-project-lang"
            required
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-project-desc">Description</Label>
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
          Project is active
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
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
      title={isEditing ? `Edit ${channel?.name}` : "Create Output Channel"}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {activeError ? (
          <ErrorBanner
            error={activeError}
            title="Channel action failed"
          />
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="channel-name">Channel Name</Label>
          <Input
            id="channel-name"
            required
            placeholder="Tech Daily Shorts"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="channel-platform">Platform</Label>
            <NativeSelect
              id="channel-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as ChannelPlatform)}
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-ratio">Aspect Ratio</Label>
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
            <Label htmlFor="channel-duration">Duration (sec)</Label>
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
            Channel is active
          </label>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending
              ? "Saving..."
              : isEditing
                ? "Save Changes"
                : "Create Channel"}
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
      title="Assign Project Member"
      description="Grant a project-scoped role to a newsroom user."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {assignMutation.error ? (
          <ErrorBanner
            error={assignMutation.error}
            title="Could not assign member"
          />
        ) : null}

        {canReadUsers && users.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="member-user-select">User</Label>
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
            <Label htmlFor="member-user-id">User UUID</Label>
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
          <Label htmlFor="member-role">Project Role</Label>
          <NativeSelect
            id="member-role"
            value={roleName}
            onChange={(e) => setRoleName(e.target.value)}
          >
            {ROLE_NAMES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={assignMutation.isPending}>
            {assignMutation.isPending ? "Assigning..." : "Assign Role"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
