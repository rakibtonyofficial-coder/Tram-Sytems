import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { TaskPriority } from "@/types/control/projects";
import { setTaskStatus } from "./actions";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// The shared TaskStatus type still lists the original four statuses;
// the projects-depth migration widened the column to six. These views
// use the full set locally.
type TaskStatusValue =
  | "todo"
  | "in_progress"
  | "review"
  | "blocked"
  | "done"
  | "cancelled";

const TASK_STATUSES: { value: TaskStatusValue; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "review", label: "Review" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_LABEL = new Map(TASK_STATUSES.map((s) => [s.value, s.label]));

const STATUS_CLASS: Record<TaskStatusValue, string> = {
  todo: styles.badge,
  in_progress: `${styles.badge} ${styles.badgePurple}`,
  review: `${styles.badge} ${styles.badgeAmber}`,
  blocked: `${styles.badge} ${styles.badgeRed}`,
  done: `${styles.badge} ${styles.badgeGreen}`,
  cancelled: styles.badge,
};

const PRIORITY_CLASS: Record<TaskPriority, string> = {
  low: styles.badge,
  medium: `${styles.badge} ${styles.badgePurple}`,
  high: `${styles.badge} ${styles.badgeAmber}`,
  urgent: `${styles.badge} ${styles.badgeRed}`,
};

const PRIORITIES: TaskPriority[] = ["low", "medium", "high", "urgent"];

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  status: TaskStatusValue;
  priority: TaskPriority;
  assigned_to: string | null;
  due_date: string | null;
  completed_at: string | null;
  projects: { name: string } | null;
};

type Member = { userId: string; name: string };

function isOpen(task: TaskRow): boolean {
  return task.status !== "done" && task.status !== "cancelled";
}

export default async function TeamTasksPage({
  searchParams,
}: {
  searchParams: Promise<{
    member?: string;
    project?: string;
    status?: string;
    priority?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const memberFilter = params.member ?? "";
  const projectFilter = params.project ?? "";
  const statusFilter = params.status ?? "";
  const priorityFilter = params.priority ?? "";

  // Workspace members (for the workload strip and the member filter),
  // top-level tasks across every project, and the project list (for the
  // project filter) are independent — fetch them in one round trip.
  const [{ data: memberRows }, { data, error }, { data: projectRows }] =
    await Promise.all([
      supabase
        .from("workspace_members")
        .select("user_id, created_at")
        .eq("workspace_id", context.workspace.id)
        .order("created_at", { ascending: true })
        .limit(200),
      supabase
        .from("tasks")
        .select(
          "id, project_id, title, status, priority, assigned_to, due_date, completed_at, projects(name)"
        )
        .eq("workspace_id", context.workspace.id)
        .is("parent_id", null)
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(500),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name", { ascending: true })
        .limit(200),
    ]);

  const memberIds = (memberRows ?? []).map((row) => row.user_id as string);

  const tasks = (data ?? []) as unknown as TaskRow[];

  const projects = (projectRows ?? []) as { id: string; name: string }[];

  // Display names for members and anyone a task is assigned to.
  const profileIds = new Set<string>(memberIds);
  for (const task of tasks) {
    if (task.assigned_to) profileIds.add(task.assigned_to);
  }
  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", [...profileIds]);

  const nameById = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    if (profile.full_name) nameById.set(profile.id, profile.full_name);
  }

  const members: Member[] = memberIds.map((userId) => ({
    userId,
    name: nameById.get(userId) ?? "Team member",
  }));

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date().getTime() - 7 * 24 * 60 * 60 * 1000;

  // Workload strip: computed from the full loaded set (before the
  // table filters) so it stays a stable picture of everyone's load.
  const workload = members.map((member) => {
    const mine = tasks.filter((task) => task.assigned_to === member.userId);
    return {
      ...member,
      open: mine.filter(isOpen).length,
      overdue: mine.filter(
        (task) => isOpen(task) && task.due_date && task.due_date < today
      ).length,
      doneThisWeek: mine.filter(
        (task) =>
          task.status === "done" &&
          task.completed_at &&
          new Date(task.completed_at).getTime() >= weekAgo
      ).length,
    };
  });
  const unassigned = tasks.filter((task) => !task.assigned_to);
  const unassignedStats = {
    open: unassigned.filter(isOpen).length,
    overdue: unassigned.filter(
      (task) => isOpen(task) && task.due_date && task.due_date < today
    ).length,
    doneThisWeek: unassigned.filter(
      (task) =>
        task.status === "done" &&
        task.completed_at &&
        new Date(task.completed_at).getTime() >= weekAgo
    ).length,
  };

  const filtered = tasks.filter((task) => {
    if (memberFilter === "unassigned") {
      if (task.assigned_to) return false;
    } else if (memberFilter && task.assigned_to !== memberFilter) {
      return false;
    }
    if (projectFilter && task.project_id !== projectFilter) return false;
    if (statusFilter && task.status !== statusFilter) return false;
    if (priorityFilter && task.priority !== priorityFilter) return false;
    return true;
  });

  const hasFilters = Boolean(
    memberFilter || projectFilter || statusFilter || priorityFilter
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Team tasks, <em>everyone&rsquo;s load.</em>
          </h1>
          <p className={styles.subtitle}>
            Every top-level task in {context.workspace.name}, visible to the
            whole workspace — filter by member, project, status or priority.
          </p>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The project tables are not live on Supabase yet. Run the projects
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}

      <div className={styles.stats}>
        {workload.map((member) => (
          <div key={member.userId} className={styles.stat}>
            <p className={styles.statLabel}>{member.name}</p>
            <p className={styles.statValue}>{member.open}</p>
            <p className={styles.statHint}>
              open · {member.overdue} overdue · {member.doneThisWeek} done
              this week
            </p>
          </div>
        ))}
        {unassigned.length > 0 && (
          <div className={styles.stat}>
            <p className={styles.statLabel}>Unassigned</p>
            <p className={styles.statValue}>{unassignedStats.open}</p>
            <p className={styles.statHint}>
              open · {unassignedStats.overdue} overdue ·{" "}
              {unassignedStats.doneThisWeek} done this week
            </p>
          </div>
        )}
      </div>

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <select
            name="member"
            defaultValue={memberFilter}
            className={styles.select}
            aria-label="Filter by member"
          >
            <option value="">All members</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
            <option value="unassigned">Unassigned</option>
          </select>
          <select
            name="project"
            defaultValue={projectFilter}
            className={styles.select}
            aria-label="Filter by project"
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <select
            name="status"
            defaultValue={statusFilter}
            className={styles.select}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
          <select
            name="priority"
            defaultValue={priorityFilter}
            className={styles.select}
            aria-label="Filter by priority"
          >
            <option value="">All priorities</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`${styles.btnPrimary} ${styles.btnSmall}`}
          >
            Filter
          </button>
          {hasFilters && (
            <Link
              href="/control/tasks/team"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Clear
            </Link>
          )}
        </form>

        <p className={styles.panelHint} style={{ marginTop: 10 }}>
          Showing {filtered.length} of {tasks.length} tasks
          {hasFilters ? " (filtered)" : ""}.
        </p>

        {filtered.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No tasks match</p>
            <p className={styles.emptyText}>
              {tasks.length === 0
                ? "No tasks have been created in this workspace yet."
                : "Try widening the filters above."}
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Assignee</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Due</th>
                  <th>Set status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((task) => {
                  const overdue =
                    isOpen(task) && task.due_date && task.due_date < today;
                  return (
                    <tr key={task.id}>
                      <td className={styles.cellStrong}>
                        <Link
                          href={`/control/projects/${task.project_id}/tasks/${task.id}`}
                        >
                          {task.title}
                        </Link>
                      </td>
                      <td className={styles.cellMuted}>
                        {task.projects?.name ?? "—"}
                      </td>
                      <td>
                        {task.assigned_to
                          ? (nameById.get(task.assigned_to) ?? "Team member")
                          : "Unassigned"}
                      </td>
                      <td>
                        <span
                          className={
                            STATUS_CLASS[task.status] ?? styles.badge
                          }
                        >
                          {STATUS_LABEL.get(task.status) ?? task.status}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            PRIORITY_CLASS[task.priority] ?? styles.badge
                          }
                        >
                          {task.priority}
                        </span>
                      </td>
                      <td
                        className={styles.cellMuted}
                        style={
                          overdue ? { color: "var(--tc-red, #f87171)" } : undefined
                        }
                      >
                        {task.due_date
                          ? overdue
                            ? `${task.due_date} · overdue`
                            : task.due_date
                          : "—"}
                      </td>
                      <td>
                        <form
                          action={setTaskStatus}
                          className={styles.linkRow}
                        >
                          <input type="hidden" name="id" value={task.id} />
                          <input
                            type="hidden"
                            name="filter_member"
                            value={memberFilter}
                          />
                          <input
                            type="hidden"
                            name="filter_project"
                            value={projectFilter}
                          />
                          <input
                            type="hidden"
                            name="filter_status"
                            value={statusFilter}
                          />
                          <input
                            type="hidden"
                            name="filter_priority"
                            value={priorityFilter}
                          />
                          <select
                            className={styles.select}
                            name="status"
                            defaultValue={task.status}
                            style={{ width: "auto" }}
                            aria-label={`Status for ${task.title}`}
                          >
                            {TASK_STATUSES.map((status) => (
                              <option key={status.value} value={status.value}>
                                {status.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className={`${styles.btnGhost} ${styles.btnSmall}`}
                          >
                            Save
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
