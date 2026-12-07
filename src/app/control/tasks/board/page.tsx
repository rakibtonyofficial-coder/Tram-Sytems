import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import TaskBoard, {
  type BoardColumn,
  type BoardStatus,
  type BoardTask,
} from "./board-client";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Cancelled tasks are intentionally not a board column (see subtitle);
// they stay reachable from My Work, the team view and the calendar.
const COLUMNS: BoardColumn[] = [
  { status: "todo", label: "To do" },
  { status: "in_progress", label: "In progress" },
  { status: "review", label: "Review" },
  { status: "blocked", label: "Blocked" },
  { status: "done", label: "Done" },
];

const BOARD_STATUSES = new Set<string>(COLUMNS.map((c) => c.status));

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  priority: BoardTask["priority"];
  assigned_to: string | null;
  due_date: string | null;
  estimate_minutes: number | null;
  projects: { name: string } | null;
};

export default async function TaskBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const projectFilter = params.project ?? "";

  // Projects for the filter (and card labels come from the join below).
  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name", { ascending: true })
    .limit(200);

  const projects = (projectRows ?? []) as { id: string; name: string }[];

  let query = supabase
    .from("tasks")
    .select(
      "id, project_id, title, status, priority, assigned_to, due_date, estimate_minutes, projects(name)"
    )
    .eq("workspace_id", context.workspace.id)
    .is("parent_id", null)
    .neq("status", "cancelled")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(500);

  if (projectFilter) {
    query = query.eq("project_id", projectFilter);
  }

  const { data, error } = await query;
  const rows = (data ?? []) as unknown as TaskRow[];

  // Assignee display names.
  const assigneeIds = [
    ...new Set(
      rows.map((row) => row.assigned_to).filter((id): id is string => !!id)
    ),
  ];
  const nameById = new Map<string, string>();
  if (assigneeIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", assigneeIds);
    for (const profile of profileRows ?? []) {
      if (profile.full_name) nameById.set(profile.id, profile.full_name);
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  const tasks: BoardTask[] = rows
    .filter((row) => BOARD_STATUSES.has(row.status))
    .map((row) => ({
      id: row.id,
      projectId: row.project_id,
      projectName: row.projects?.name ?? "—",
      title: row.title,
      status: row.status as BoardStatus,
      priority: row.priority,
      assigneeName: row.assigned_to
        ? (nameById.get(row.assigned_to) ?? "Team member")
        : null,
      dueDate: row.due_date,
      estimateMinutes: row.estimate_minutes ?? null,
      overdue:
        !!row.due_date && row.due_date < today && row.status !== "done",
    }));

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Task board, <em>drag it done.</em>
          </h1>
          <p className={styles.subtitle}>
            Top-level tasks across {context.workspace.name} — drag cards
            between columns to update status. Cancelled tasks are not shown
            on the board; find them in the team view.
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

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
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
          <button
            type="submit"
            className={`${styles.btnPrimary} ${styles.btnSmall}`}
          >
            Filter
          </button>
          <span className={styles.panelHint}>
            {tasks.length} task{tasks.length === 1 ? "" : "s"} on the board
          </span>
        </form>
      </section>

      {tasks.length === 0 && !error ? (
        <section className={styles.panel}>
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Nothing on the board yet</p>
            <p className={styles.emptyText}>
              {projectFilter
                ? "No open tasks in this project yet — the columns below are ready when they arrive."
                : "No tasks have been created in this workspace yet — the columns below are ready when they arrive."}
            </p>
          </div>
        </section>
      ) : null}

      {!error ? <TaskBoard columns={COLUMNS} tasks={tasks} /> : null}
    </div>
  );
}
