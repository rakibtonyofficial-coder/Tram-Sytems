import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import TaskList from "../ui/task-list";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * My Work — the ClickUp-style list over every task in the workspace:
 * grouped by status with collapsible sections, inline-editable
 * cells, subtasks inline, and the task modal on open. The dataset
 * loads in one parallel wave (tasks + projects + members) plus one
 * batched follow-up for time sums — no per-task queries.
 */
export default async function MyWorkPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Wave 1: tasks (with project names), quick-add project options and
  // the workspace members, all in parallel.
  const [{ data, error }, { data: projectData }, membersResult] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("*, projects(name)")
        .eq("workspace_id", workspaceId)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true })
        .limit(600),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .limit(200),
      loadWorkspaceMembers(supabase, workspaceId),
    ]);

  const rows = (data ?? []) as unknown as TaskDataRow[];
  const projects = (projectData ?? []) as { id: string; name: string }[];

  // Wave 2: aggregate time entries in Postgres so the page transfers
  // one summary per task instead of up to 5,000 raw time-entry rows.
  const taskIds = rows.map((row) => row.id);
  let timeRows: TimeDataRow[] = [];
  let blockerCounts = new Map<string, number>();
  if (taskIds.length > 0) {
    const [timeResult, counts] = await Promise.all([
      supabase.rpc("get_task_time_summaries", {
        p_workspace_id: workspaceId,
        p_task_ids: taskIds,
      }),
      loadOpenBlockerCounts(supabase, workspaceId, taskIds),
    ]);
    const summaries = (timeResult.data ?? []) as {
      taskId: string;
      loggedMinutes: number;
      runningEntryId: string | null;
      runningUserId: string | null;
      runningStartedAt: string | null;
    }[];
    timeRows = summaries.flatMap((summary) => [
      ...(summary.loggedMinutes > 0
        ? [{
            task_id: summary.taskId,
            user_id: "",
            minutes: summary.loggedMinutes,
            started_at: null,
          }]
        : []),
      ...(summary.runningUserId && summary.runningStartedAt
        ? [{
            task_id: summary.taskId,
            user_id: summary.runningUserId,
            minutes: null,
            started_at: summary.runningStartedAt,
          }]
        : []),
    ]);
    blockerCounts = counts;
    if (timeResult.error) {
      console.error("Task time summary failed:", timeResult.error.message);
    }
  }

  const tasks = assembleTaskViewTasks(rows, timeRows, blockerCounts);
  const open = tasks.filter((task) => task.status !== "done");
  const mine = tasks.filter((task) => task.assignedTo === context.userId);
  const mineOpen = mine.filter((task) => task.status !== "done");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            My <em>Work</em>
          </h1>
          <p className={styles.subtitle}>
            {open.length} open task{open.length === 1 ? "" : "s"} across{" "}
            {context.workspace.name} · {mineOpen.length} assigned to you ·{" "}
            click any cell to edit in place, or open a task for the full
            view
          </p>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}

      {!error && (
        <TaskList
          initialTasks={tasks}
          members={membersResult.members}
          currentUserId={context.userId}
          projects={projects}
          groupByOptions={["status", "assignee", "project", "priority"]}
          showScope
          defaultScope="mine"
        />
      )}
    </div>
  );
}
