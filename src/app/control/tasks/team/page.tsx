import { formatMinutes } from "@/lib/control/people";
import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { Avatar } from "../../ui/task-bits";
import TaskList from "../../ui/task-list";
import styles from "../../ui/ui.module.css";
import listStyles from "../../ui/task-list.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * Team Tasks — every task in the workspace on the shared ClickUp
 * list, grouped by assignee by default (toolbar can regroup by
 * status / project / priority). The strip on top summarises each
 * member's load: open + overdue counts, completions this week and
 * estimated load against their weekly capacity (People data).
 */
export default async function TeamTasksPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Wave 1: every task (top-level + subtasks, for nesting), the
  // quick-add project options, members, and member capacity.
  const [{ data, error }, { data: projectData }, membersResult, capacityResult] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("*, projects(name)")
        .eq("workspace_id", workspaceId)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true })
        .limit(1000),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .limit(200),
      loadWorkspaceMembers(supabase, workspaceId),
      supabase
        .from("workspace_members")
        .select("user_id, capacity_hours")
        .eq("workspace_id", workspaceId),
    ]);

  const rows = (data ?? []) as unknown as TaskDataRow[];
  const projects = (projectData ?? []) as { id: string; name: string }[];

  // capacity_hours arrives with the People migration; when the
  // column is missing the query errors and the strip simply shows
  // counts without capacity bars.
  const capacityById = new Map<string, number>();
  if (!capacityResult.error) {
    for (const row of capacityResult.data ?? []) {
      const hours = Number(row.capacity_hours);
      if (Number.isFinite(hours) && hours > 0) {
        capacityById.set(row.user_id as string, hours);
      }
    }
  }

  // Wave 2: time sums + open-blocker counts, batched.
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

  const tasks = assembleTaskViewTasks(rows, timeRows, blockerCounts);
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = Date.parse(today) - 7 * 24 * 60 * 60 * 1000;
  const isOpen = (status: string) =>
    status !== "done" && status !== "cancelled";

  const workload = membersResult.members.map((member) => {
    const mine = tasks.filter((task) => task.assignedTo === member.id);
    const open = mine.filter((task) => isOpen(task.status));
    const estimateMinutes = open.reduce(
      (sum, task) => sum + (task.estimateMinutes ?? 0),
      0
    );
    const capacityHours = capacityById.get(member.id) ?? null;
    return {
      ...member,
      open: open.length,
      overdue: open.filter(
        (task) => task.dueDate && task.dueDate < today
      ).length,
      doneThisWeek: mine.filter(
        (task) =>
          task.status === "done" &&
          task.completedAt &&
          new Date(task.completedAt).getTime() >= weekAgo
      ).length,
      estimateMinutes,
      capacityHours,
      loadPct:
        capacityHours && estimateMinutes > 0
          ? Math.min(100, Math.round((estimateMinutes / (capacityHours * 60)) * 100))
          : 0,
    };
  });
  const unassignedOpen = tasks.filter(
    (task) => !task.assignedTo && isOpen(task.status)
  ).length;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Team tasks, <em>everyone&rsquo;s load.</em>
          </h1>
          <p className={styles.subtitle}>
            Every task in {context.workspace.name} on one list, grouped by
            assignee — click any cell to edit in place, or open a task for
            the full view.
            {unassignedOpen > 0
              ? ` ${unassignedOpen} open task${unassignedOpen === 1 ? " is" : "s are"} unassigned.`
              : ""}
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

      {!error && (
        <>
          <div className={listStyles.workloadStrip}>
            {workload.map((member) => (
              <div key={member.id} className={listStyles.workloadCard}>
                <div className={listStyles.workloadHead}>
                  <Avatar userId={member.id} name={member.name} size={26} />
                  <span className={listStyles.workloadName}>{member.name}</span>
                </div>
                <p className={listStyles.workloadStats}>
                  {member.open} open · {member.overdue} overdue ·{" "}
                  {member.doneThisWeek} done this week
                </p>
                {member.capacityHours ? (
                  <>
                    <div className={listStyles.capacityTrack}>
                      <div
                        className={listStyles.capacityFill}
                        style={{ width: `${member.loadPct}%` }}
                      />
                    </div>
                    <p className={listStyles.workloadStats}>
                      Est. {formatMinutes(member.estimateMinutes)} of{" "}
                      {member.capacityHours}h weekly capacity
                    </p>
                  </>
                ) : (
                  <p className={listStyles.workloadStats}>
                    {member.estimateMinutes > 0
                      ? `Est. ${formatMinutes(member.estimateMinutes)} of open work`
                      : "No estimates on open tasks"}
                  </p>
                )}
              </div>
            ))}
          </div>

          <TaskList
            initialTasks={tasks}
            members={membersResult.members}
            currentUserId={context.userId}
            projects={projects}
            groupByOptions={["status", "assignee", "project", "priority"]}
            defaultGroupBy="assignee"
          />
        </>
      )}
    </div>
  );
}
