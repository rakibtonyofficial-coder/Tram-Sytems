import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarRange,
  CircleDollarSign,
  ClipboardCheck,
  File,
  FileText,
  Flag,
  Paperclip,
  Plus,
  Users,
} from "lucide-react";
import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  type Project,
  type ProjectDoc,
  type Task,
} from "@/types/control/projects";
import ProjectTasks from "./project-tasks";
import ProjectHeader from "./project-header";
import ProjectTimeline, {
  type TimelineDependency,
} from "./project-timeline";
import DocEditor from "./doc-editor";
import OverviewWidgets, { type OverviewWidgetsData } from "./overview-widgets";
import {
  MilestoneDueEditor,
  MilestoneNameEditor,
} from "../milestone-inline";
import { createDoc } from "./docs-actions";
import detail from "./detail.module.css";
import {
  addMilestone,
  addProjectMember,
  deleteMilestone,
  deleteProjectFile,
  removeProjectMember,
  submitDeliverableForReview,
  toggleMilestone,
  updateProject,
  uploadProjectFile,
} from "./actions";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProjectRow = Project & { companies: { id: string; name: string } | null };

// Projects-depth fields (migration 20261207003000). Optional because
// the columns do not exist before the migration runs; every read
// below is defensive.
type ProjectDepthRow = ProjectRow & {
  created_by?: string | null;
  priority?: string | null;
  budget?: number | string | null;
  currency?: string | null;
  manager_id?: string | null;
};

type MemberOption = { id: string; name: string };

type MilestoneRow = {
  id: string;
  name: string;
  due_date: string | null;
  completed_at: string | null;
};

type ProjectFileRow = {
  id: string;
  name: string;
  size_bytes: number | null;
  uploaded_by: string;
  // Portal-upgrade marker (migration 20261210110000): set when
  // the file was uploaded by a client through the portal.
  // Null for team uploads — and for every row until the
  // migration runs (the loader retries without the column).
  portal_access_id: string | null;
  created_at: string;
  downloadUrl: string | null;
};

type DeliverableReviewRow = {
  id: string;
  title: string;
  note: string | null;
  status: string;
  client_comment: string | null;
  task_id: string | null;
  created_at: string;
  decided_at: string | null;
};

// Widened status set from the projects-depth migration. The shared
// PROJECT_STATUSES list predates it, so the form uses this local list.
const PROJECT_CURRENCY_OPTIONS = ["EUR", "USD", "BDT"];

function projectStatusBadge(status: string): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "at_risk":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return styles.badge;
  }
}

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0
    ? `${hours}h ${String(minutes).padStart(2, "0")}m`
    : `${hours}h`;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function MigrationNote({ children }: { children: React.ReactNode }) {
  return <div className={styles.notice}>{children}</div>;
}

async function loadMembers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string
): Promise<MemberOption[]> {
  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const userIds = (memberRows ?? []).map((row) => row.user_id as string);
  if (userIds.length === 0) return [];

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", userIds);

  const nameById = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    nameById.set(
      profile.id as string,
      (profile.full_name as string | null)?.trim() || "Team member"
    );
  }

  return userIds.map((id) => ({ id, name: nameById.get(id) ?? "Team member" }));
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; tab?: string; doc?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const tab =
    query.tab === "tasks" || query.tab === "timeline" || query.tab === "docs"
      ? query.tab
      : "overview";
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // ---- Data loading: two parallel waves total ----
  // Wave A fetches everything that only needs the project id and the
  // workspace (project, ALL tasks incl. subtasks, milestones, member
  // links, files, companies, members) in a single round trip. Wave B
  // below fetches what depends on wave A rows: time entries (need
  // task ids) and signed file URLs (need storage paths). Before this
  // restructure the same data took four-plus sequential waves, with
  // the task list, subtask counts and time sums in separate rounds.
  const [
    { data: projectData },
    { data: taskData },
    { data: milestoneData, error: milestonesError },
    { data: memberLinkData, error: memberLinksError },
    { data: fileData, error: filesError },
    { data: companies },
    members,
    { data: reviewData, error: reviewsError },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("*, companies(id, name)")
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select("*")
      .eq("project_id", id)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("project_milestones")
      .select("id, name, due_date, completed_at")
      .eq("project_id", id)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("project_members")
      .select("user_id")
      .eq("project_id", id)
      .eq("workspace_id", workspaceId),
    // Portal-upgrade marker column: until migration
    // 20261210110000 runs the column does not exist, so on
    // error retry without it (rows then read as team uploads).
    (async () => {
      const withMarker = await supabase
        .from("project_files")
        .select(
          "id, name, size_bytes, uploaded_by, portal_access_id, created_at, storage_path"
        )
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
      if (!withMarker.error) return withMarker;
      return supabase
        .from("project_files")
        .select("id, name, size_bytes, uploaded_by, created_at, storage_path")
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
    })(),
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
    loadMembers(supabase, workspaceId),
    // Deliverable reviews (portal-upgrade migration): a
    // missing table degrades to the migration note below.
    supabase
      .from("deliverable_reviews")
      .select(
        "id, title, note, status, client_comment, task_id, created_at, decided_at"
      )
      .eq("project_id", id)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }),
  ]);

  if (!projectData) notFound();

  const deliverableReviews: DeliverableReviewRow[] | null = reviewsError
    ? null
    : ((reviewData ?? []) as DeliverableReviewRow[]);
  const project = projectData as ProjectDepthRow;

  const allTaskRows = (taskData ?? []) as unknown as TaskDataRow[];
  const tasks = allTaskRows.filter((row) => !row.parent_id) as unknown as Task[];

  const memberName = new Map(members.map((member) => [member.id, member.name]));

  // ---- Projects-depth data (migration 20261207003000) ----
  // Each query degrades independently: a null result means the table
  // or columns are not live yet, and the panel renders a muted note
  // instead of breaking the page.
  const milestones: MilestoneRow[] | null = milestonesError
    ? null
    : ((milestoneData ?? []) as MilestoneRow[]);

  const addedMemberIds: string[] | null = memberLinksError
    ? null
    : (memberLinkData ?? []).map((row) => row.user_id as string);

  // Wave B (one parallel round trip): time entries for the project's
  // tasks + signed download URLs for its files. The time query keeps
  // the billable fallback: `billable` only exists after the depth
  // migration, so on error it retries without the column and the
  // billable figure stays unknown (null).
  const allTaskIds = allTaskRows.map((row) => row.id);
  const loadTime = async (): Promise<{
    summary: { total: number; billable: number | null } | null;
    rows: TimeDataRow[];
  }> => {
    if (allTaskIds.length === 0) return { summary: null, rows: [] };
    const sumMinutes = (
      rows: { minutes: number | null; billable?: boolean | null }[],
      billableOnly: boolean
    ) =>
      rows.reduce((sum, row) => {
        if (row.minutes == null) return sum;
        if (billableOnly && row.billable !== true) return sum;
        return sum + row.minutes;
      }, 0);

    const withBillable = await supabase
      .from("time_entries")
      .select("task_id, user_id, minutes, started_at, billable")
      .eq("workspace_id", workspaceId)
      .in("task_id", allTaskIds);
    if (!withBillable.error) {
      const rows = (withBillable.data ?? []) as (TimeDataRow & {
        billable: boolean | null;
      })[];
      return {
        summary: {
          total: sumMinutes(rows, false),
          billable: sumMinutes(rows, true),
        },
        rows,
      };
    }
    const plain = await supabase
      .from("time_entries")
      .select("task_id, user_id, minutes, started_at")
      .eq("workspace_id", workspaceId)
      .in("task_id", allTaskIds);
    if (plain.error) return { summary: null, rows: [] };
    const rows = (plain.data ?? []) as TimeDataRow[];
    return { summary: { total: sumMinutes(rows, false), billable: null }, rows };
  };

  const loadFiles = async (): Promise<ProjectFileRow[] | null> => {
    if (filesError) return null;
    return Promise.all(
      (fileData ?? []).map(async (row) => {
        const { data: signed } = await supabase.storage
          .from("project-files")
          .createSignedUrl(row.storage_path as string, 60);
        return {
          id: row.id as string,
          name: row.name as string,
          size_bytes: (row.size_bytes as number | null) ?? null,
          uploaded_by: row.uploaded_by as string,
          portal_access_id:
            (row as { portal_access_id?: string | null }).portal_access_id ??
            null,
          created_at: row.created_at as string,
          downloadUrl: signed?.signedUrl ?? null,
        };
      })
    );
  };

  // Recent comments (activity feed) + task dependencies (timeline
  // arrows) ride the same wave B — both only need the task ids.
  const loadComments = async (): Promise<
    {
      id: string;
      task_id: string;
      body: string;
      created_by: string;
      created_at: string;
    }[]
  > => {
    if (allTaskIds.length === 0) return [];
    const { data, error } = await supabase
      .from("task_comments")
      .select("id, task_id, body, created_by, created_at")
      .eq("workspace_id", workspaceId)
      .in("task_id", allTaskIds)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) return [];
    return (data ?? []) as {
      id: string;
      task_id: string;
      body: string;
      created_by: string;
      created_at: string;
    }[];
  };

  const loadDependencies = async (): Promise<TimelineDependency[]> => {
    if (allTaskIds.length === 0) return [];
    const { data, error } = await supabase
      .from("task_dependencies")
      .select("task_id, depends_on_task_id")
      .eq("workspace_id", workspaceId)
      .in("task_id", allTaskIds);
    if (error) return [];
    return (data ?? []).map((row) => ({
      taskId: row.task_id as string,
      dependsOnTaskId: row.depends_on_task_id as string,
    }));
  };

  const [timeResult, projectFiles, blockerCounts, recentComments, dependencies] =
    await Promise.all([
      loadTime(),
      loadFiles(),
      loadOpenBlockerCounts(supabase, workspaceId, allTaskIds),
      loadComments(),
      loadDependencies(),
    ]);
  const timeSummary = timeResult.summary;

  // The ClickUp dataset for the Tasks section (List + Board + modal):
  // subtasks nested, time folded in, blocker counts attached, all
  // assembled in JS.
  const viewTasks = assembleTaskViewTasks(
    allTaskRows,
    timeResult.rows,
    blockerCounts
  );

  const doneCount = tasks.filter((task) => task.status === "done").length;
  const progressPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  // ---- Overview widgets data ----
  // Status breakdown, overdue/upcoming lists, milestone progress and
  // the recent-activity feed, all derived from rows already loaded.
  // NOTE on activity: the shared `activities` table only references
  // contacts/companies/deals (no project_id/task_id columns), so
  // project activity is NOT written there — the feed below is built
  // from real project sources: task completions, task creations,
  // comments and logged time.
  const widgetToday = new Date().toISOString().slice(0, 10);
  const isOpenTask = (task: Task) =>
    task.status !== "done" && (task.status as string) !== "cancelled";
  const taskRef = (task: Task) => ({
    id: task.id,
    title: task.title,
    dueDate: task.due_date as string,
    assigneeName: task.assigned_to
      ? (memberName.get(task.assigned_to) ?? null)
      : null,
  });
  const overdueTasks = tasks
    .filter((task) => isOpenTask(task) && task.due_date && task.due_date < widgetToday)
    .sort((a, b) => (a.due_date as string).localeCompare(b.due_date as string));
  const upcomingTasks = tasks
    .filter((task) => isOpenTask(task) && task.due_date && task.due_date >= widgetToday)
    .sort((a, b) => (a.due_date as string).localeCompare(b.due_date as string))
    .slice(0, 5);
  const statusOrder = [
    "todo",
    "in_progress",
    "review",
    "blocked",
    "done",
    "cancelled",
  ];
  const statusBreakdown = statusOrder
    .map((status) => ({
      status,
      count: tasks.filter((task) => task.status === status).length,
    }))
    .filter((row) => row.count > 0);
  const milestoneWidgetRows = (milestones ?? []).map((milestone) => ({
    id: milestone.id,
    name: milestone.name,
    dueDate: milestone.due_date,
    completed: !!milestone.completed_at,
    overdue:
      !milestone.completed_at &&
      !!milestone.due_date &&
      milestone.due_date < widgetToday,
  }));
  const activityTimeLabel = (iso: string) => {
    const then = new Date(iso).getTime();
    const diffMs = new Date().getTime() - then;
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return iso.slice(0, 10);
  };
  const taskTitleById = new Map(tasks.map((task) => [task.id, task.title]));
  const activityItems: OverviewWidgetsData["activity"] = [
    ...tasks
      .filter((task) => task.completed_at)
      .map((task) => ({
        key: `done-${task.id}`,
        text: `✓ Completed “${task.title}”`,
        at: (task.completed_at ?? task.created_at) as string,
        taskId: task.id as string | null,
      })),
    ...tasks.map((task) => ({
      key: `created-${task.id}`,
      text: `＋ Task created “${task.title}”`,
      at: task.created_at,
      taskId: task.id as string | null,
    })),
    ...recentComments.map((comment) => ({
      key: `comment-${comment.id}`,
      text: `💬 ${memberName.get(comment.created_by) ?? "Team member"} commented on “${taskTitleById.get(comment.task_id) ?? "a task"}”: ${comment.body.length > 90 ? `${comment.body.slice(0, 90)}…` : comment.body}`,
      at: comment.created_at,
      taskId: comment.task_id as string | null,
    })),
    ...timeResult.rows
      .filter((row) => row.minutes != null && row.minutes > 0 && row.started_at)
      .map((row, index) => ({
        key: `time-${index}-${row.task_id}`,
        text: `⏱ ${memberName.get(row.user_id) ?? "Team member"} logged ${formatMinutes(row.minutes as number)} on “${taskTitleById.get(row.task_id) ?? "a task"}”`,
        at: row.started_at as string,
        taskId: row.task_id as string | null,
      })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)
    .map((item) => ({
      key: item.key,
      text: item.text,
      atLabel: activityTimeLabel(item.at),
      taskId: item.taskId,
    }));
  const widgetsData: OverviewWidgetsData = {
    statusBreakdown,
    totalTasks: tasks.length,
    overdue: overdueTasks.slice(0, 5).map(taskRef),
    overdueCount: overdueTasks.length,
    upcoming: upcomingTasks.map(taskRef),
    milestones: milestoneWidgetRows,
    milestonePct:
      milestoneWidgetRows.length > 0
        ? Math.round(
            (milestoneWidgetRows.filter((row) => row.completed).length /
              milestoneWidgetRows.length) *
              100
          )
        : 0,
    activity: activityItems,
  };

  // Team display list: the creator and the manager are implicit
  // members; project_members rows add the rest (and are removable).
  type TeamEntry = { id: string; badges: string[]; removable: boolean };
  const teamById = new Map<string, TeamEntry>();
  const ensureEntry = (userId: string): TeamEntry => {
    const existing = teamById.get(userId);
    if (existing) return existing;
    const entry: TeamEntry = { id: userId, badges: [], removable: false };
    teamById.set(userId, entry);
    return entry;
  };
  if (project.created_by) {
    ensureEntry(project.created_by).badges.push("Creator");
  }
  if (project.manager_id) {
    ensureEntry(project.manager_id).badges.push("Manager");
  }
  for (const userId of addedMemberIds ?? []) {
    ensureEntry(userId).removable = true;
  }
  const teamEntries = [...teamById.values()];
  const addableMembers = members.filter((member) => !teamById.has(member.id));

  const milestonesDone =
    milestones?.filter((milestone) => milestone.completed_at).length ?? 0;

  const budgetLabel =
    project.budget != null && project.budget !== ""
      ? `${Number(project.budget).toLocaleString()} ${project.currency ?? "BDT"}`
      : null;

  // ---- Timeline data (geometry lives in the client component) ----
  const todayStr = new Date().toISOString().slice(0, 10);

  // ---- Docs tab data (project_docs; degrades like the other
  // depth panels when the migration has not run) ----
  let docs: ProjectDoc[] | null = null;
  if (tab === "docs") {
    const { data: docData, error: docsError } = await supabase
      .from("project_docs")
      .select("*")
      .eq("project_id", id)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    docs = docsError ? null : ((docData ?? []) as ProjectDoc[]);
  }
  const activeDoc =
    docs && query.doc
      ? (docs.find((doc) => doc.id === query.doc) ?? null)
      : null;

  return (
    <div className={styles.page}>
      <div className={detail.docWrap}>
      <ProjectHeader
        projectId={project.id}
        initialName={project.name}
        initialIcon={project.icon ?? null}
        initialStatus={project.status}
        initialPriority={project.priority ?? null}
        initialManagerId={project.manager_id ?? null}
        initialCompanyId={project.company_id ?? null}
        initialStartDate={project.start_date ?? null}
        initialDueDate={project.due_date ?? null}
        members={members}
        companies={(companies ?? []).map((company) => ({
          id: company.id as string,
          name: company.name as string,
        }))}
        budgetLabel={budgetLabel}
        progressPct={progressPct}
        doneCount={doneCount}
        totalTasks={tasks.length}
      />

      {query.error && (
        <div className={styles.error}>
          Something went wrong saving. Please check the fields and try again.
        </div>
      )}

      <nav className={detail.tabs} aria-label="Project views">
        <Link
          href={`/control/projects/${project.id}`}
          className={`${detail.tab} ${tab === "overview" ? detail.tabActive : ""}`}
        >
          Overview
        </Link>
        <Link
          href={`/control/projects/${project.id}?tab=tasks`}
          className={`${detail.tab} ${tab === "tasks" ? detail.tabActive : ""}`}
        >
          Tasks
          <span className={detail.tabCount}>{tasks.length}</span>
        </Link>
        <Link
          href={`/control/projects/${project.id}?tab=timeline`}
          className={`${detail.tab} ${tab === "timeline" ? detail.tabActive : ""}`}
        >
          Timeline
        </Link>
        <Link
          href={`/control/projects/${project.id}?tab=docs`}
          className={`${detail.tab} ${tab === "docs" ? detail.tabActive : ""}`}
        >
          Docs
        </Link>
      </nav>

      {tab === "overview" ? (
        <>
      <OverviewWidgets data={widgetsData} projectId={project.id} />
      <section className={detail.section}>
        <div
          className={styles.linkRow}
          style={{ justifyContent: "space-between" }}
        >
          <span className={projectStatusBadge(project.status)}>
            {project.status}
          </span>
          <span className={styles.cardMeta}>
            {doneCount} of {tasks.length} tasks done · {progressPct}%
          </span>
        </div>
        <div className={styles.progressTrack} style={{ marginTop: 14 }}>
          <div
            className={styles.progressFill}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {(timeSummary || budgetLabel || project.manager_id || project.priority) && (
          <div className={styles.stats} style={{ marginTop: 18 }}>
            {timeSummary && (
              <div className={`${styles.stat} ${detail.statPlain}`}>
                <p className={styles.statLabel}>Time logged</p>
                <p className={styles.statValue}>
                  {formatMinutes(timeSummary.total)}
                </p>
                <p className={styles.statHint}>
                  {timeSummary.billable != null
                    ? `${formatMinutes(timeSummary.billable)} billable`
                    : "across all project tasks"}
                </p>
              </div>
            )}
            {budgetLabel && (
              <div className={`${styles.stat} ${detail.statPlain}`}>
                <p className={styles.statLabel}>Budget</p>
                <p className={styles.statValue}>{budgetLabel}</p>
                <p className={styles.statHint}>project budget</p>
              </div>
            )}
            {project.manager_id && (
              <div className={`${styles.stat} ${detail.statPlain}`}>
                <p className={styles.statLabel}>Manager</p>
                <p className={styles.statValue}>
                  {memberName.get(project.manager_id) ?? "Team member"}
                </p>
                <p className={styles.statHint}>project manager</p>
              </div>
            )}
            {project.priority && (
              <div className={`${styles.stat} ${detail.statPlain}`}>
                <p className={styles.statLabel}>Priority</p>
                <p className={styles.statValue}>{project.priority}</p>
                <p className={styles.statHint}>delivery priority</p>
              </div>
            )}
          </div>
        )}
        {project.description && (
          <p className={styles.subtitle} style={{ maxWidth: "none" }}>
            {project.description}
          </p>
        )}
      </section>

      <details className={detail.section}>
        <summary
          className={detail.sectionTitle}
          style={{ cursor: "pointer" }}
        >
          <CircleDollarSign size={17} aria-hidden /> Budget &amp; description
        </summary>
        <p className={styles.panelHint}>
          Name, status, priority, manager, client and dates now edit
          inline in the header above — this panel keeps the budget and
          the long description.
        </p>
        <form
          action={updateProject}
          className={styles.form}
          style={{ marginTop: 16 }}
        >
          <input type="hidden" name="id" value={project.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Budget</span>
              <input
                className={styles.input}
                name="budget"
                type="number"
                min="0"
                step="0.01"
                defaultValue={project.budget ?? ""}
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Currency</span>
              <select
                className={styles.select}
                name="currency"
                defaultValue={project.currency ?? "BDT"}
              >
                {PROJECT_CURRENCY_OPTIONS.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea
              className={styles.textarea}
              name="description"
              defaultValue={project.description ?? ""}
            />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Save changes
            </button>
          </div>
        </form>
      </details>

      <section className={detail.section}>
        <h2 className={detail.sectionTitle}><Flag size={17} aria-hidden /> Milestones</h2>
        {milestones === null ? (
          <MigrationNote>
            Milestones arrive with the Projects depth migration.
          </MigrationNote>
        ) : (
          <>
            <p className={styles.panelHint}>
              {milestonesDone} of {milestones.length} complete
            </p>
            {milestones.length === 0 ? (
              <p className={styles.cellMuted}>No milestones yet.</p>
            ) : (
              <div>
                {milestones.map((milestone) => {
                  const daysUntil = milestone.due_date
                    ? Math.round(
                        (new Date(`${milestone.due_date}T00:00:00Z`).getTime() -
                          new Date(`${todayStr}T00:00:00Z`).getTime()) /
                          86400000
                      )
                    : null;
                  const milestoneOverdue =
                    !milestone.completed_at &&
                    daysUntil !== null &&
                    daysUntil < 0;
                  const daysLabel =
                    milestone.completed_at || daysUntil === null
                      ? null
                      : daysUntil === 0
                        ? "due today"
                        : daysUntil > 0
                          ? `in ${daysUntil}d`
                          : `${Math.abs(daysUntil)}d overdue`;
                  return (
                  <div key={milestone.id} className={detail.nRow}>
                    <div className={styles.grow}>
                      <MilestoneNameEditor
                        milestoneId={milestone.id}
                        initialName={milestone.name}
                        completed={!!milestone.completed_at}
                      />{" "}
                      <span className={styles.cellMuted}>
                        <MilestoneDueEditor
                          milestoneId={milestone.id}
                          initialDueDate={milestone.due_date}
                          overdue={milestoneOverdue}
                        />
                        {[
                          daysLabel,
                          milestone.completed_at
                            ? `completed ${milestone.completed_at.slice(0, 10)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .map((part) => ` · ${part}`)
                          .join("")}
                      </span>
                    </div>
                    <form action={toggleMilestone}>
                      <input type="hidden" name="project_id" value={project.id} />
                      <input
                        type="hidden"
                        name="milestone_id"
                        value={milestone.id}
                      />
                      <input
                        type="hidden"
                        name="complete"
                        value={milestone.completed_at ? "0" : "1"}
                      />
                      <button type="submit" className={styles.btnQuiet}>
                        {milestone.completed_at ? "Reopen" : "Complete"}
                      </button>
                    </form>
                    <form action={deleteMilestone}>
                      <input type="hidden" name="project_id" value={project.id} />
                      <input
                        type="hidden"
                        name="milestone_id"
                        value={milestone.id}
                      />
                      <button type="submit" className={styles.btnQuietDanger}>
                        Delete
                      </button>
                    </form>
                  </div>
                  );
                })}
              </div>
            )}
            <form
              action={addMilestone}
              className={styles.form}
              style={{ marginTop: 16 }}
            >
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Milestone name *</span>
                  <input className={styles.input} name="name" required />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Due date</span>
                  <input className={styles.input} name="due_date" type="date" />
                </label>
              </div>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Add milestone
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className={detail.section}>
        <h2 className={detail.sectionTitle}><Users size={17} aria-hidden /> Team</h2>
        <p className={styles.panelHint}>
          The creator and manager are always on the project; add other
          workspace members below.
        </p>
        {teamEntries.length === 0 ? (
          <p className={styles.cellMuted}>No team members yet.</p>
        ) : (
          <div>
            {teamEntries.map((entry) => (
              <div key={entry.id} className={detail.nRow}>
                <span className={detail.avatarChip} aria-hidden>
                  {initialsOf(memberName.get(entry.id) ?? "Team member")}
                </span>
                <div className={styles.grow}>
                  <span className={styles.cellStrong}>
                    {memberName.get(entry.id) ?? "Team member"}
                  </span>{" "}
                  {entry.badges.map((badge) => (
                    <span key={badge} className={styles.badge}>
                      {badge}
                    </span>
                  ))}
                </div>
                {entry.removable && addedMemberIds !== null && (
                  <form action={removeProjectMember}>
                    <input
                      type="hidden"
                      name="project_id"
                      value={project.id}
                    />
                    <input type="hidden" name="user_id" value={entry.id} />
                    <button type="submit" className={styles.btnQuietDanger}>
                      Remove
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
        {addedMemberIds === null ? (
          <div style={{ marginTop: 16 }}>
            <MigrationNote>
              Project member management arrives with the Projects depth
              migration.
            </MigrationNote>
          </div>
        ) : addableMembers.length > 0 ? (
          <form
            action={addProjectMember}
            className={styles.form}
            style={{ marginTop: 16 }}
          >
            <input type="hidden" name="project_id" value={project.id} />
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Add a member</span>
                <select className={styles.select} name="user_id" required>
                  <option value="">Choose a team member</option>
                  {addableMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Add member
              </button>
            </div>
          </form>
        ) : (
          <p className={styles.panelHint} style={{ marginTop: 16 }}>
            Everyone in the workspace is already on this project.
          </p>
        )}
      </section>

      <section className={detail.section}>
        <h2 className={detail.sectionTitle}><Paperclip size={17} aria-hidden /> Files</h2>
        {projectFiles === null ? (
          <MigrationNote>
            Project files arrive with the Projects depth migration.
          </MigrationNote>
        ) : (
          <>
            {projectFiles.length === 0 ? (
              <p className={styles.cellMuted}>No files uploaded yet.</p>
            ) : (
              <div>
                {projectFiles.map((file) => (
                  <div key={file.id} className={detail.nRow}>
                    <File size={16} className={detail.nRowIcon} aria-hidden />
                    <div className={styles.grow}>
                      <span className={styles.cellStrong}>{file.name}</span>{" "}
                      {file.portal_access_id && (
                        <span
                          className={`${styles.badge} ${styles.badgePurple}`}
                        >
                          Client upload
                        </span>
                      )}{" "}
                      <span className={styles.cellMuted}>
                        {formatBytes(file.size_bytes)} ·{" "}
                        {file.portal_access_id
                          ? "Uploaded by the client"
                          : (memberName.get(file.uploaded_by) ??
                            "Team member")}{" "}
                        · {file.created_at.slice(0, 10)}
                      </span>
                    </div>
                    {file.downloadUrl && (
                      <a
                        href={file.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.btnQuiet}
                      >
                        Download
                      </a>
                    )}
                    <form action={deleteProjectFile}>
                      <input
                        type="hidden"
                        name="project_id"
                        value={project.id}
                      />
                      <input type="hidden" name="file_id" value={file.id} />
                      <button type="submit" className={styles.btnQuietDanger}>
                        Delete
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            )}
            <form
              action={uploadProjectFile}
              className={styles.form}
              style={{ marginTop: 16 }}
              encType="multipart/form-data"
            >
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Upload a file (max 10 MB)</span>
                  <input
                    className={styles.input}
                    type="file"
                    name="file"
                    required
                  />
                </label>
              </div>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Upload file
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className={detail.section}>
        <h2 className={detail.sectionTitle}><ClipboardCheck size={17} aria-hidden /> Client review</h2>
        {deliverableReviews === null ? (
          <MigrationNote>
            Client reviews arrive with the Portal upgrade migration.
          </MigrationNote>
        ) : (
          <>
            <p className={styles.panelHint}>
              Send finished work to the client&apos;s portal. They can
              approve it or request changes, and you will see their answer
              here (and in Notifications).
            </p>
            {deliverableReviews.length > 0 && (
              <div style={{ marginTop: 12 }}>
                {deliverableReviews.map((review) => (
                  <div key={review.id} className={detail.nRow}>
                    <ClipboardCheck
                      size={16}
                      className={detail.nRowIcon}
                      aria-hidden
                    />
                    <div className={styles.grow}>
                      <span className={styles.cellStrong}>{review.title}</span>{" "}
                      <span
                        className={
                          review.status === "approved"
                            ? `${styles.badge} ${styles.badgeGreen}`
                            : review.status === "changes_requested"
                              ? `${styles.badge} ${styles.badgeRed}`
                              : `${styles.badge} ${styles.badgeAmber}`
                        }
                      >
                        {review.status === "approved"
                          ? "Approved"
                          : review.status === "changes_requested"
                            ? "Changes requested"
                            : "Waiting for client"}
                      </span>
                      <div className={styles.cellMuted}>
                        {review.task_id
                          ? `For task: ${
                              allTaskRows.find(
                                (row) => row.id === review.task_id
                              )?.title ?? "—"
                            } · `
                          : ""}
                        Sent {review.created_at.slice(0, 10)}
                        {review.decided_at
                          ? ` · decided ${review.decided_at.slice(0, 10)}`
                          : ""}
                      </div>
                      {review.note && (
                        <div className={styles.cellMuted}>{review.note}</div>
                      )}
                      {review.client_comment && (
                        <div className={styles.cellMuted}>
                          Client said: {review.client_comment}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <form
              action={submitDeliverableForReview}
              className={styles.form}
              style={{ marginTop: 16 }}
            >
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>What are you sending?</span>
                  <input
                    className={styles.input}
                    type="text"
                    name="title"
                    placeholder="e.g. New homepage design — v2"
                    required
                    maxLength={200}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Linked task (optional)</span>
                  <select className={styles.select} name="task_id" defaultValue="">
                    <option value="">No task</option>
                    {tasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Note for the client (optional)</span>
                <textarea
                  className={styles.textarea}
                  name="note"
                  placeholder="What to look at, what changed since last time…"
                  maxLength={2000}
                />
              </label>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Send for client review
                </button>
              </div>
            </form>
          </>
        )}
      </section>

        </>
      ) : tab === "tasks" ? (
        <ProjectTasks
          projectId={project.id}
          initialTasks={viewTasks}
          members={members}
          currentUserId={context.userId}
        />
      ) : tab === "timeline" ? (
        <section className={detail.section}>
          <h2 className={detail.sectionTitle}><CalendarRange size={17} aria-hidden /> Timeline</h2>
          <ProjectTimeline
            projectId={project.id}
            initialTasks={tasks.map((task) => ({
              id: task.id,
              title: task.title,
              status: task.status,
              startDate: task.start_date ?? null,
              dueDate: task.due_date ?? null,
              createdAt: task.created_at,
            }))}
            milestones={(milestones ?? []).map((milestone) => ({
              id: milestone.id,
              name: milestone.name,
              dueDate: milestone.due_date,
              completed: !!milestone.completed_at,
            }))}
            dependencies={dependencies}
            todayStr={todayStr}
          />
        </section>
      ) : (
        <>
          <section className={detail.section}>
            <h2 className={detail.sectionTitle}><FileText size={17} aria-hidden /> Docs</h2>
            <p className={styles.panelHint}>
              Project notes and documents, Notion-style — Markdown with
              in-place editing and autosave, kept with the project.
            </p>
            {docs === null ? (
              <MigrationNote>
                Project docs arrive with the People &amp; Projects
                migration (20261207007000).
              </MigrationNote>
            ) : (
              <>
                {docs.length === 0 ? (
                  <p className={styles.cellMuted}>
                    No docs yet. Write the first one below.
                  </p>
                ) : (
                  <div>
                    {docs.map((doc) => (
                      <div key={doc.id} className={detail.nRow}>
                        <FileText
                          size={16}
                          className={detail.nRowIcon}
                          aria-hidden
                        />
                        <div className={styles.grow}>
                          <Link
                            href={`/control/projects/${project.id}?tab=docs&doc=${doc.id}`}
                            className={detail.nRowTitle}
                          >
                            {doc.title}
                          </Link>{" "}
                          <span className={styles.cellMuted}>
                            updated {doc.updated_at.slice(0, 10)} ·{" "}
                            {doc.updated_by
                              ? (memberName.get(doc.updated_by) ??
                                "Team member")
                              : (memberName.get(doc.created_by) ??
                                "Team member")}
                          </span>
                        </div>
                        {activeDoc?.id === doc.id && (
                          <span className={styles.badge}>Open</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <form action={createDoc} className={detail.ghostForm}>
                  <input
                    type="hidden"
                    name="project_id"
                    value={project.id}
                  />
                  <Plus size={15} aria-hidden />
                  <input
                    className={detail.ghostInput}
                    name="title"
                    required
                    placeholder="New doc — type a title and press Create"
                    aria-label="New doc title"
                  />
                  <button type="submit" className={styles.btnQuiet}>
                    Create
                  </button>
                </form>
              </>
            )}
          </section>

          {docs !== null && activeDoc && (
            <DocEditor
              projectId={project.id}
              doc={activeDoc}
              authorLabel={
                activeDoc.updated_by
                  ? (memberName.get(activeDoc.updated_by) ?? "Team member")
                  : (memberName.get(activeDoc.created_by) ?? "Team member")
              }
            />
          )}
        </>
      )}
      </div>
    </div>
  );
}
