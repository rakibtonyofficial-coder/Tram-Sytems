import { LayoutGrid } from "lucide-react";
import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import TaskBoard from "./board-client";
import TasksViewBar from "../../ui/tasks-view-bar";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Cancelled tasks are intentionally not a board column;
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
  // query, aggregated in JS — no per-task queries) plus open-blocker
  // counts for the card badges.
  const taskIds = rows.map((row) => row.id);
  let timeRows: TimeDataRow[] = [];
  let blockerCounts = new Map<string, number>();
  if (taskIds.length > 0) {
    const [entryResult, counts] = await Promise.all([
      supabase
        .from("time_entries")
        .select("task_id, user_id, minutes, started_at")
        .eq("workspace_id", workspaceId)
        .in("task_id", taskIds)
        .limit(5000),
      loadOpenBlockerCounts(supabase, workspaceId, taskIds),
    ]);
    timeRows = (entryResult.data ?? []) as TimeDataRow[];
    blockerCounts = counts;
  }

  // Cancelled tasks stay in the dataset: the board renders them in
  // its collapsed Cancelled strip instead of dropping them.
  const tasks = assembleTaskViewTasks(rows, timeRows, blockerCounts);

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <LayoutGrid size={19} aria-hidden />
          </span>
          <h1 className={styles.pageHeadTitle}>Task Board</h1>
        </div>
      </header>

      <TasksViewBar />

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
          projects={projects}
          projectFilter={projectFilter || undefined}
        />
      ) : null}
    </div>
  );
}
