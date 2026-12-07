import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Project,
  type ProjectDoc,
  type Task,
} from "@/types/control/projects";
import ProjectBoard, { type BoardTask } from "./project-board";
import { createDoc, deleteDoc, updateDoc } from "./docs-actions";
import detail from "./detail.module.css";
import {
  addMilestone,
  addProjectMember,
  createTask,
  deleteMilestone,
  deleteProjectFile,
  removeProjectMember,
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
  created_at: string;
  downloadUrl: string | null;
};

// Widened status set from the projects-depth migration. The shared
// PROJECT_STATUSES list predates it, so the form uses this local list.
const PROJECT_STATUS_OPTIONS = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];

const PROJECT_PRIORITY_OPTIONS = ["low", "medium", "high", "urgent"];

const PROJECT_CURRENCY_OPTIONS = ["BDT", "USD", "EUR"];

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
    query.tab === "timeline" || query.tab === "docs" ? query.tab : "overview";
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: projectData } = await supabase
    .from("projects")
    .select("*, companies(id, name)")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!projectData) notFound();
  const project = projectData as ProjectDepthRow;

  const [{ data: taskData }, { data: subtaskRows }, { data: companies }, members] =
    await Promise.all([
      supabase
        .from("tasks")
        .select(
          "id, title, status, priority, due_date, assigned_to, created_at, estimate_minutes"
        )
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .is("parent_id", null)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("tasks")
        .select("id, parent_id")
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .not("parent_id", "is", null),
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name"),
      loadMembers(supabase, workspaceId),
    ]);

  const tasks = (taskData ?? []) as Task[];

  const subtaskCounts = new Map<string, number>();
  for (const row of subtaskRows ?? []) {
    const parentId = row.parent_id as string;
    subtaskCounts.set(parentId, (subtaskCounts.get(parentId) ?? 0) + 1);
  }

  const memberName = new Map(members.map((member) => [member.id, member.name]));

  // ---- Projects-depth data (migration 20261207003000) ----
  // Each query degrades independently: a null result means the table
  // or columns are not live yet, and the panel renders a muted note
  // instead of breaking the page.

  // Milestones, member links and files are independent of each other —
  // fetch them in one round trip.
  const [
    { data: milestoneData, error: milestonesError },
    { data: memberLinkData, error: memberLinksError },
    { data: fileData, error: filesError },
  ] = await Promise.all([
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
    supabase
      .from("project_files")
      .select("id, name, size_bytes, uploaded_by, created_at, storage_path")
      .eq("project_id", id)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false }),
  ]);
  const milestones: MilestoneRow[] | null = milestonesError
    ? null
    : ((milestoneData ?? []) as MilestoneRow[]);

  const addedMemberIds: string[] | null = memberLinksError
    ? null
    : (memberLinkData ?? []).map((row) => row.user_id as string);
  let projectFiles: ProjectFileRow[] | null = null;
  if (!filesError) {
    projectFiles = await Promise.all(
      (fileData ?? []).map(async (row) => {
        const { data: signed } = await supabase.storage
          .from("project-files")
          .createSignedUrl(row.storage_path as string, 60);
        return {
          id: row.id as string,
          name: row.name as string,
          size_bytes: (row.size_bytes as number | null) ?? null,
          uploaded_by: row.uploaded_by as string,
          created_at: row.created_at as string,
          downloadUrl: signed?.signedUrl ?? null,
        };
      })
    );
  }

  // Time logged on this project's tasks (top-level tasks + subtasks).
  // `billable` only exists after the migration, so the query retries
  // without it and the billable figure stays unknown (null).
  const allTaskIds = [
    ...tasks.map((task) => task.id),
    ...(subtaskRows ?? []).map((row) => row.id as string),
  ];
  let timeSummary: { total: number; billable: number | null } | null = null;
  if (allTaskIds.length > 0) {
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
      .select("minutes, billable")
      .eq("workspace_id", workspaceId)
      .in("task_id", allTaskIds);

    if (!withBillable.error) {
      const rows = (withBillable.data ?? []) as {
        minutes: number | null;
        billable: boolean | null;
      }[];
      timeSummary = {
        total: sumMinutes(rows, false),
        billable: sumMinutes(rows, true),
      };
    } else {
      const plain = await supabase
        .from("time_entries")
        .select("minutes")
        .eq("workspace_id", workspaceId)
        .in("task_id", allTaskIds);
      if (!plain.error) {
        const rows = (plain.data ?? []) as { minutes: number | null }[];
        timeSummary = { total: sumMinutes(rows, false), billable: null };
      }
    }
  }

  const boardTasks: BoardTask[] = tasks.map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.due_date,
    assigneeName: task.assigned_to
      ? (memberName.get(task.assigned_to) ?? null)
      : null,
    subtaskCount: subtaskCounts.get(task.id) ?? 0,
    estimateMinutes: task.estimate_minutes ?? null,
  }));

  const doneCount = tasks.filter((task) => task.status === "done").length;
  const progressPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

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

  // ---- Timeline geometry (server-computed positions) ----
  const todayStr = new Date().toISOString().slice(0, 10);
  const toDayNumber = (dateStr: string) =>
    new Date(`${dateStr}T00:00:00Z`).getTime() / 86400000;
  const timelineDates: string[] = [todayStr];
  if (project.start_date) timelineDates.push(project.start_date);
  if (project.due_date) timelineDates.push(project.due_date);
  for (const task of tasks) {
    timelineDates.push(task.created_at.slice(0, 10));
    if (task.due_date) timelineDates.push(task.due_date);
  }
  for (const milestone of milestones ?? []) {
    if (milestone.due_date) timelineDates.push(milestone.due_date);
  }
  const timelineMin = timelineDates.reduce((a, b) => (a < b ? a : b));
  const timelineMax = timelineDates.reduce((a, b) => (a > b ? a : b));
  const timelineRange = Math.max(
    1,
    toDayNumber(timelineMax) - toDayNumber(timelineMin)
  );
  const timelinePct = (dateStr: string) =>
    Math.min(
      100,
      Math.max(
        0,
        ((toDayNumber(dateStr) - toDayNumber(timelineMin)) / timelineRange) *
          100
      )
    );
  const timelineTodayPct = timelinePct(todayStr);
  const datedMilestones = (milestones ?? []).filter(
    (milestone) => milestone.due_date
  );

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
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery / Project</p>
          <h1 className={styles.title}>{project.name}</h1>
          <p className={styles.subtitle}>
            {[
              project.companies ? project.companies.name : "No client linked",
              project.start_date ? `starts ${project.start_date}` : null,
              project.due_date ? `due ${project.due_date}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={projectStatusBadge(project.status)}>
            {project.status}
          </span>
          <Link href="/control/projects" className={styles.btnGhost}>
            ← All projects
          </Link>
        </div>
      </header>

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
      <section className={styles.panel}>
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
              <div className={styles.stat}>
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
              <div className={styles.stat}>
                <p className={styles.statLabel}>Budget</p>
                <p className={styles.statValue}>{budgetLabel}</p>
                <p className={styles.statHint}>project budget</p>
              </div>
            )}
            {project.manager_id && (
              <div className={styles.stat}>
                <p className={styles.statLabel}>Manager</p>
                <p className={styles.statValue}>
                  {memberName.get(project.manager_id) ?? "Team member"}
                </p>
                <p className={styles.statHint}>project manager</p>
              </div>
            )}
            {project.priority && (
              <div className={styles.stat}>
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

      <details className={styles.panel}>
        <summary
          className={styles.panelTitle}
          style={{ cursor: "pointer" }}
        >
          Edit project details
        </summary>
        <form
          action={updateProject}
          className={styles.form}
          style={{ marginTop: 16 }}
        >
          <input type="hidden" name="id" value={project.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Project name *</span>
              <input
                className={styles.input}
                name="name"
                defaultValue={project.name}
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Client company</span>
              <select
                className={styles.select}
                name="company_id"
                defaultValue={project.company_id ?? ""}
              >
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Status</span>
              <select
                className={styles.select}
                name="status"
                defaultValue={project.status}
              >
                {PROJECT_STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Start date</span>
              <input
                className={styles.input}
                name="start_date"
                type="date"
                defaultValue={project.start_date ?? ""}
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Due date</span>
              <input
                className={styles.input}
                name="due_date"
                type="date"
                defaultValue={project.due_date ?? ""}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Priority</span>
              <select
                className={styles.select}
                name="priority"
                defaultValue={project.priority ?? "medium"}
              >
                {PROJECT_PRIORITY_OPTIONS.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Manager</span>
              <select
                className={styles.select}
                name="manager_id"
                defaultValue={project.manager_id ?? ""}
              >
                <option value="">No manager</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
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

      <section>
        <ProjectBoard projectId={project.id} tasks={boardTasks} />
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Milestones</h2>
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
                {milestones.map((milestone) => (
                  <div key={milestone.id} className={styles.listRow}>
                    <div className={styles.grow}>
                      <span
                        className={styles.cellStrong}
                        style={
                          milestone.completed_at
                            ? { textDecoration: "line-through" }
                            : undefined
                        }
                      >
                        {milestone.name}
                      </span>{" "}
                      <span className={styles.cellMuted}>
                        {[
                          milestone.due_date
                            ? `due ${milestone.due_date}`
                            : "no due date",
                          milestone.completed_at
                            ? `completed ${milestone.completed_at.slice(0, 10)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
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
                      <button type="submit" className={styles.btnSmall}>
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
                      <button type="submit" className={styles.btnSmall}>
                        Delete
                      </button>
                    </form>
                  </div>
                ))}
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

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Team</h2>
        <p className={styles.panelHint}>
          The creator and manager are always on the project; add other
          workspace members below.
        </p>
        {teamEntries.length === 0 ? (
          <p className={styles.cellMuted}>No team members yet.</p>
        ) : (
          <div>
            {teamEntries.map((entry) => (
              <div key={entry.id} className={styles.listRow}>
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
                    <button type="submit" className={styles.btnSmall}>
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

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Files</h2>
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
                  <div key={file.id} className={styles.listRow}>
                    <div className={styles.grow}>
                      {file.downloadUrl ? (
                        <a
                          href={file.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={styles.cellStrong}
                        >
                          {file.name}
                        </a>
                      ) : (
                        <span className={styles.cellStrong}>{file.name}</span>
                      )}{" "}
                      <span className={styles.cellMuted}>
                        {formatBytes(file.size_bytes)} ·{" "}
                        {memberName.get(file.uploaded_by) ?? "Team member"} ·{" "}
                        {file.created_at.slice(0, 10)}
                      </span>
                    </div>
                    <form action={deleteProjectFile}>
                      <input
                        type="hidden"
                        name="project_id"
                        value={project.id}
                      />
                      <input type="hidden" name="file_id" value={file.id} />
                      <button type="submit" className={styles.btnSmall}>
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

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add a task</h2>
        <p className={styles.panelHint}>
          New tasks land on the board in the status you pick.
        </p>
        <form action={createTask} className={styles.form}>
          <input type="hidden" name="project_id" value={project.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Task title *</span>
              <input className={styles.input} name="title" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Status</span>
              <select className={styles.select} name="status" defaultValue="todo">
                {TASK_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Priority</span>
              <select
                className={styles.select}
                name="priority"
                defaultValue="medium"
              >
                {TASK_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Assignee</span>
              <select
                className={styles.select}
                name="assigned_to"
                defaultValue=""
              >
                <option value="">Unassigned</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Due date</span>
              <input className={styles.input} name="due_date" type="date" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Estimate (minutes)</span>
              <input
                className={styles.input}
                name="estimate_minutes"
                type="number"
                min="0"
                step="15"
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Add task
            </button>
          </div>
        </form>
      </section>
        </>
      ) : tab === "timeline" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Timeline</h2>
          <p className={styles.panelHint}>
            Each task runs from the day it was created to its due date; a
            dot marks a task with no due date yet. Milestones appear as
            diamonds on their due dates, and the pale line is today.
          </p>
          {tasks.length === 0 && datedMilestones.length === 0 ? (
            <p className={styles.cellMuted}>
              Nothing to place on a timeline yet — add a task or a
              milestone and it will show up here.
            </p>
          ) : (
            <div className={detail.timeline}>
              <div className={detail.timelineAxis}>
                <span>{timelineMin}</span>
                <span>{timelineMax}</span>
              </div>
              {tasks.map((task) => {
                const startDate = task.created_at.slice(0, 10);
                const startPct = timelinePct(startDate);
                const isDone = task.status === "done";
                const isOverdue =
                  !!task.due_date &&
                  task.due_date < todayStr &&
                  !isDone &&
                  (task.status as string) !== "cancelled";
                return (
                  <div key={task.id} className={detail.timelineRow}>
                    <div className={detail.timelineLabel}>
                      <Link
                        href={`/control/projects/${project.id}/tasks/${task.id}`}
                      >
                        {task.title}
                      </Link>
                      <span className={detail.timelineMeta}>
                        {task.status}
                        {task.due_date
                          ? ` · due ${task.due_date}`
                          : " · no due date"}
                        {isDone ? " · ✓ done" : ""}
                        {isOverdue ? " · overdue" : ""}
                      </span>
                    </div>
                    <div className={detail.timelineTrack}>
                      <span
                        className={detail.timelineToday}
                        style={{ left: `${timelineTodayPct}%` }}
                      />
                      {task.due_date ? (
                        <span
                          className={`${detail.timelineBar} ${
                            isDone
                              ? detail.timelineBarDone
                              : isOverdue
                                ? detail.timelineBarOverdue
                                : ""
                          }`}
                          style={{
                            left: `${startPct}%`,
                            width: `${Math.max(
                              timelinePct(task.due_date) - startPct,
                              1.5
                            )}%`,
                          }}
                        />
                      ) : (
                        <span
                          className={detail.timelineDot}
                          style={{ left: `${startPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
              {datedMilestones.map((milestone) => (
                <div key={milestone.id} className={detail.timelineRow}>
                  <div className={detail.timelineLabel}>
                    ◆ {milestone.name}
                    <span className={detail.timelineMeta}>
                      milestone · due {milestone.due_date}
                      {milestone.completed_at ? " · ✓ complete" : ""}
                    </span>
                  </div>
                  <div className={detail.timelineTrack}>
                    <span
                      className={detail.timelineToday}
                      style={{ left: `${timelineTodayPct}%` }}
                    />
                    <span
                      className={`${detail.timelineDiamond} ${
                        milestone.completed_at
                          ? detail.timelineDiamondDone
                          : ""
                      }`}
                      style={{
                        left: `${timelinePct(milestone.due_date as string)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Docs</h2>
            <p className={styles.panelHint}>
              Project notes and documents, Notion-style — plain text with
              line breaks, kept with the project.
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
                      <div key={doc.id} className={styles.listRow}>
                        <div className={styles.grow}>
                          <Link
                            href={`/control/projects/${project.id}?tab=docs&doc=${doc.id}`}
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
                <form
                  action={createDoc}
                  className={styles.form}
                  style={{ marginTop: 16 }}
                >
                  <input
                    type="hidden"
                    name="project_id"
                    value={project.id}
                  />
                  <div className={styles.formRow}>
                    <label className={styles.field}>
                      <span className={styles.label}>New doc title *</span>
                      <input
                        className={styles.input}
                        name="title"
                        required
                        placeholder="Kickoff notes"
                      />
                    </label>
                  </div>
                  <div>
                    <button type="submit" className={styles.btnPrimary}>
                      Create doc
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>

          {docs !== null && activeDoc && (
            <section className={styles.panel}>
              <div
                className={styles.linkRow}
                style={{ justifyContent: "space-between" }}
              >
                <h2 className={styles.panelTitle}>{activeDoc.title}</h2>
                <form action={deleteDoc}>
                  <input
                    type="hidden"
                    name="project_id"
                    value={project.id}
                  />
                  <input type="hidden" name="doc_id" value={activeDoc.id} />
                  <button
                    type="submit"
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                  >
                    Delete doc
                  </button>
                </form>
              </div>
              <p className={styles.panelHint}>
                Last updated {activeDoc.updated_at.slice(0, 10)} by{" "}
                {activeDoc.updated_by
                  ? (memberName.get(activeDoc.updated_by) ?? "Team member")
                  : (memberName.get(activeDoc.created_by) ?? "Team member")}
              </p>
              {activeDoc.content.trim() === "" ? (
                <p className={styles.cellMuted}>
                  This doc is empty — write it with Edit doc below.
                </p>
              ) : (
                <div className={detail.docBody}>
                  {activeDoc.content.split("\n").map((line, index) =>
                    line.trim() === "" ? (
                      <p key={index}>&nbsp;</p>
                    ) : (
                      <p key={index}>{line}</p>
                    )
                  )}
                </div>
              )}
              <details style={{ marginTop: 18 }}>
                <summary
                  className={styles.panelTitle}
                  style={{ cursor: "pointer", fontSize: 13 }}
                >
                  Edit doc
                </summary>
                <form
                  action={updateDoc}
                  className={styles.form}
                  style={{ marginTop: 14 }}
                >
                  <input
                    type="hidden"
                    name="project_id"
                    value={project.id}
                  />
                  <input type="hidden" name="doc_id" value={activeDoc.id} />
                  <label className={styles.field}>
                    <span className={styles.label}>Title *</span>
                    <input
                      className={styles.input}
                      name="title"
                      required
                      defaultValue={activeDoc.title}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>Content</span>
                    <textarea
                      className={`${styles.textarea} ${detail.docTextarea}`}
                      name="content"
                      defaultValue={activeDoc.content}
                    />
                  </label>
                  <div>
                    <button type="submit" className={styles.btnPrimary}>
                      Save doc
                    </button>
                  </div>
                </form>
              </details>
            </section>
          )}
        </>
      )}
    </div>
  );
}
