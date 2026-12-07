import {
  assembleTaskViewTasks,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import TaskBoard from "./board-client";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Cancelled tasks are intentionally not a board column (see subtitle);
// they stay reachable from My Work, the team view and the calendar.
// The board client renders the five BOARD_STATUS_VALUES columns.

export default async function TaskBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const projectFilter = params.project ?? "";
  const workspaceId = context.workspace.id;

  // Wave 1 (one parallel round trip): filter projects, every task in
  // scope (top-level + subtasks, for card progress and the modal),
  // and the workspace members.
  let taskQuery = supabase
    .from("tasks")
    .select("*, projects(name)")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1000);
  if (projectFilter) {
    taskQuery = taskQuery.eq("project_id", projectFilter);
  }

  const [{ data: projectRows }, { data, error }, membersResult] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .limit(200),
      taskQuery,
      loadWorkspaceMembers(supabase, workspaceId),
    ]);

  const projects = (projectRows ?? []) as { id: string; name: string }[];
  const rows = (data ?? []) as unknown as TaskDataRow[];

  // Wave 2: time sums for exactly the tasks in scope (one batched
  // query, aggregated in JS — no per-task queries).
  const taskIds = rows.map((row) => row.id);
  let timeRows: TimeDataRow[] = [];
  if (taskIds.length > 0) {
    const { data: entryData } = await supabase
      .from("time_entries")
      .select("task_id, user_id, minutes, started_at")
      .eq("workspace_id", workspaceId)
      .in("task_id", taskIds)
      .limit(5000);
    timeRows = (entryData ?? []) as TimeDataRow[];
  }

  const tasks = assembleTaskViewTasks(rows, timeRows).filter(
    (task) => task.status !== "cancelled"
  );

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
            between columns to update status, or click a card to open the
            full task. Cancelled tasks are not shown on the board; find
            them in the team view.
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

      {!error ? (
        <TaskBoard
          initialTasks={tasks}
          members={membersResult.members}
          currentUserId={context.userId}
        />
      ) : null}
    </div>
  );
}
