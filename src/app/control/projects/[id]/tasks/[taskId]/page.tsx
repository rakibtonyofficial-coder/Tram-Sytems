import Link from "next/link";
import { notFound } from "next/navigation";
import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  loadTaskDetail,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import TaskDetailClient from "./task-detail-client";
import styles from "../../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * Task detail page — the modal experience at page size, on the
 * shared task store and inline actions: inline field editors in
 * the rail, description save-on-blur, subtasks, dependencies,
 * timer + manual time, and the optimistic comments thread. The
 * dataset loads in two batched waves (task + subtasks + project +
 * members, then time entries + blocker counts + detail), exactly
 * like the list surfaces — no mega Save-changes form anymore.
 */
export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string; taskId: string }>;
}) {
  const { id: projectId, taskId } = await params;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: taskData } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!taskData) notFound();
  const taskRow = taskData as unknown as TaskDataRow;

  const [{ data: projectData }, { data: subtaskData }, membersResult] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name")
        .eq("id", projectId)
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      supabase
        .from("tasks")
        .select("*")
        .eq("parent_id", taskId)
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true }),
      loadWorkspaceMembers(supabase, workspaceId),
    ]);

  if (!projectData) notFound();
  const project = projectData as { id: string; name: string };

  const rows: TaskDataRow[] = [
    { ...taskRow, projects: { name: project.name } },
    ...((subtaskData ?? []) as unknown as TaskDataRow[]),
  ];
  const rowIds = rows.map((row) => row.id);

  const [timeResult, blockerCounts, detail] = await Promise.all([
    supabase
      .from("time_entries")
      .select("task_id, user_id, minutes, started_at")
      .eq("workspace_id", workspaceId)
      .in("task_id", rowIds)
      .limit(5000),
    loadOpenBlockerCounts(supabase, workspaceId, rowIds),
    loadTaskDetail(supabase, workspaceId, context.userId, {
      id: taskId,
      project_id: projectId,
    }),
  ]);

  const [task] = assembleTaskViewTasks(
    rows,
    (timeResult.data ?? []) as TimeDataRow[],
    blockerCounts
  );
  if (!task) notFound();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery / Task</p>
          <p className={styles.subtitle} style={{ marginTop: 6 }}>
            in{" "}
            <Link
              href={`/control/projects/${project.id}`}
              style={{ color: "var(--tc-text)", fontWeight: 600 }}
            >
              {project.name}
            </Link>{" "}
            · every field edits in place
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link
            href={`/control/projects/${project.id}`}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            ← Back to project
          </Link>
          <Link
            href="/control/tasks"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            My Work
          </Link>
        </div>
      </header>

      <TaskDetailClient
        initialTask={task}
        members={membersResult.members}
        currentUserId={context.userId}
        initialDetail={detail}
      />
    </div>
  );
}
