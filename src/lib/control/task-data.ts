import { entryMinutes } from "@/lib/control/people";
import { createClient } from "@/lib/supabase/server";
import type {
  TaskRunningEntry,
  TaskStatusValue,
  TaskViewMember,
  TaskViewSubtask,
  TaskViewTask,
} from "@/types/control/task-view";
import type { TaskPriority } from "@/types/control/projects";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** Raw task row as selected with `select("*")` (plus an optional
 *  embedded project name on cross-project queries). */
export type TaskDataRow = {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  start_date: string | null;
  due_date: string | null;
  estimate_minutes: number | null;
  position: number;
  completed_at: string | null;
  created_at: string;
  projects?: { name: string } | null;
};

export type TimeDataRow = {
  task_id: string;
  user_id: string;
  minutes: number | null;
  started_at?: string | null;
};

/**
 * Workspace members with display names, resolved the same way the
 * project pages do it (workspace_members → profiles). Two batched
 * queries, never per-member.
 */
export async function loadWorkspaceMembers(
  supabase: SupabaseServerClient,
  workspaceId: string
): Promise<{ members: TaskViewMember[]; nameById: Map<string, string> }> {
  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const userIds = (memberRows ?? []).map((row) => row.user_id as string);
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", userIds);
    for (const profile of profileRows ?? []) {
      nameById.set(
        profile.id as string,
        (profile.full_name as string | null)?.trim() || "Team member"
      );
    }
  }

  const members = userIds.map((id) => ({
    id,
    name: nameById.get(id) ?? "Team member",
  }));
  return { members, nameById };
}

/**
 * Nest subtasks under their parents and fold time entries into
 * per-task logged minutes + the live timer, all in JS from the two
 * batched row sets — no per-task queries anywhere.
 */
export function assembleTaskViewTasks(
  rows: TaskDataRow[],
  timeRows: TimeDataRow[],
  nowMs: number = Date.now()
): TaskViewTask[] {
  const stoppedByTask = new Map<string, number>();
  const runningByTask = new Map<string, TaskRunningEntry>();
  for (const entry of timeRows) {
    if (entry.minutes == null && entry.started_at) {
      if (!runningByTask.has(entry.task_id)) {
        runningByTask.set(entry.task_id, {
          id: "",
          userId: entry.user_id,
          startedAt: entry.started_at,
        });
      }
      continue;
    }
    stoppedByTask.set(
      entry.task_id,
      (stoppedByTask.get(entry.task_id) ?? 0) +
        entryMinutes(entry, nowMs)
    );
  }

  const subtasksByParent = new Map<string, TaskViewSubtask[]>();
  const parents: TaskDataRow[] = [];
  for (const row of rows) {
    if (row.parent_id) {
      const subtask: TaskViewSubtask = {
        id: row.id,
        parentId: row.parent_id,
        title: row.title,
        status: row.status as TaskStatusValue,
        priority: row.priority as TaskPriority,
        assignedTo: row.assigned_to,
        dueDate: row.due_date,
        estimateMinutes: row.estimate_minutes,
        createdAt: row.created_at,
      };
      const list = subtasksByParent.get(row.parent_id) ?? [];
      list.push(subtask);
      subtasksByParent.set(row.parent_id, list);
    } else {
      parents.push(row);
    }
  }

  return parents.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    projectName: row.projects?.name ?? null,
    title: row.title,
    description: row.description,
    status: row.status as TaskStatusValue,
    priority: row.priority as TaskPriority,
    assignedTo: row.assigned_to,
    startDate: row.start_date,
    dueDate: row.due_date,
    estimateMinutes: row.estimate_minutes,
    position: row.position,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    loggedMinutes: stoppedByTask.get(row.id) ?? 0,
    runningEntry: runningByTask.get(row.id) ?? null,
    subtasks: subtasksByParent.get(row.id) ?? [],
  }));
}
