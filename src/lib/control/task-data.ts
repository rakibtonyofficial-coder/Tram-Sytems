import { entryMinutes } from "@/lib/control/people";
import { createClient } from "@/lib/supabase/server";
import {
  parseTaskBlocks,
  type TaskDependencyRef,
  type TaskDetail,
  type TaskRunningEntry,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewSubtask,
  type TaskViewTask,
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
  task_type_id?: string | null;
  custom_field_values?: Record<
    string,
    string | number | boolean | string[] | null
  > | null;
  icon?: string | null;
  blocks?: unknown;
  position: number;
  completed_at: string | null;
  created_at: string;
  updated_at?: string;
  created_by?: string | null;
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
  blockerCounts?: Map<string, number>,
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
    taskTypeId: row.task_type_id ?? null,
    customFieldValues: row.custom_field_values ?? {},
    icon: row.icon?.trim() ? row.icon : null,
    blocks: parseTaskBlocks(row.blocks),
    title: row.title,
    description: row.description,
    status: row.status as TaskStatusValue,
    priority: row.priority as TaskPriority,
    assignedTo: row.assigned_to,
    createdBy: row.created_by ?? null,
    startDate: row.start_date,
    dueDate: row.due_date,
    estimateMinutes: row.estimate_minutes,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    completedAt: row.completed_at,
    openBlockerCount: blockerCounts?.get(row.id) ?? 0,
    loggedMinutes: stoppedByTask.get(row.id) ?? 0,
    runningEntry: runningByTask.get(row.id) ?? null,
    subtasks: subtasksByParent.get(row.id) ?? [],
  }));
}

/**
 * Open-blocker counts for a set of tasks: two batched queries
 * (dependency edges for those tasks, then the blockers' statuses) —
 * a blocker counts as open while its status is not done/cancelled.
 * Feeds the blocked badge on list rows and board cards.
 */
export async function loadOpenBlockerCounts(
  supabase: SupabaseServerClient,
  workspaceId: string,
  taskIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (taskIds.length === 0) return counts;

  const { data: edgeRows } = await supabase
    .from("task_dependencies")
    .select("task_id, depends_on_task_id")
    .eq("workspace_id", workspaceId)
    .in("task_id", taskIds);
  const edges = (edgeRows ?? []) as {
    task_id: string;
    depends_on_task_id: string;
  }[];
  if (edges.length === 0) return counts;

  const blockerIds = [...new Set(edges.map((edge) => edge.depends_on_task_id))];
  const { data: blockerRows } = await supabase
    .from("tasks")
    .select("id, status")
    .eq("workspace_id", workspaceId)
    .in("id", blockerIds);
  const statusById = new Map(
    (blockerRows ?? []).map((row) => [row.id as string, row.status as string])
  );

  for (const edge of edges) {
    const status = statusById.get(edge.depends_on_task_id);
    if (status && status !== "done" && status !== "cancelled") {
      counts.set(edge.task_id, (counts.get(edge.task_id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Everything the task modal and the full task page need beyond the
 * view model: comments, time entries and dependency edges (both
 * directions + same-project candidates for the blocker picker).
 * Batched queries only; display names resolved in one profiles read.
 * The caller must have verified the task is in the workspace.
 */
export async function loadTaskDetail(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  task: { id: string; project_id: string }
): Promise<TaskDetail> {
  const taskId = task.id;
  const [
    { data: commentRows },
    { data: entryRows },
    { data: blockedByRows },
    { data: blockingRows },
    { data: projectTaskRows },
  ] = await Promise.all([
    supabase
      .from("task_comments")
      .select("id, body, created_at, created_by")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("time_entries")
      .select("id, minutes, started_at, note, logged_on, user_id")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("task_dependencies")
      .select("depends_on_task_id")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId),
    supabase
      .from("task_dependencies")
      .select("task_id")
      .eq("depends_on_task_id", taskId)
      .eq("workspace_id", workspaceId),
    supabase
      .from("tasks")
      .select("id, title, status, project_id")
      .eq("project_id", task.project_id)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(300),
  ]);

  const comments = (commentRows ?? []) as {
    id: string;
    body: string;
    created_at: string;
    created_by: string;
  }[];
  const entries = (entryRows ?? []) as {
    id: string;
    minutes: number | null;
    started_at: string | null;
    note: string | null;
    logged_on: string;
    user_id: string;
  }[];

  const projectTasks = (projectTaskRows ?? []) as {
    id: string;
    title: string;
    status: string;
    project_id: string;
  }[];
  const projectTaskById = new Map(projectTasks.map((row) => [row.id, row]));
  const toRef = (row: {
    id: string;
    title: string;
    status: string;
    project_id: string;
  }): TaskDependencyRef => ({
    id: row.id,
    title: row.title,
    status: row.status as TaskStatusValue,
    projectId: row.project_id,
  });

  const blockedByIds = (blockedByRows ?? []).map(
    (row) => row.depends_on_task_id as string
  );
  const blockingIds = (blockingRows ?? []).map((row) => row.task_id as string);
  const blockedBy = blockedByIds
    .map((id) => projectTaskById.get(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .map(toRef);
  const blocking = blockingIds
    .map((id) => projectTaskById.get(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .map(toRef);
  const dependencyCandidates = projectTasks
    .filter((row) => row.id !== taskId && !blockedByIds.includes(row.id))
    .map(toRef);

  const peopleIds = new Set<string>();
  for (const comment of comments) peopleIds.add(comment.created_by);
  for (const entry of entries) peopleIds.add(entry.user_id);

  const nameById = new Map<string, string>();
  if (peopleIds.size > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", [...peopleIds]);
    for (const profile of profileRows ?? []) {
      nameById.set(
        profile.id as string,
        (profile.full_name as string | null)?.trim() || "Team member"
      );
    }
  }
  const nameOf = (id: string) => nameById.get(id) ?? "Team member";

  let loggedMinutes = 0;
  let myRunningEntry: TaskDetail["myRunningEntry"] = null;
  for (const entry of entries) {
    if (entry.minutes != null) {
      loggedMinutes += entry.minutes;
    } else if (entry.user_id === userId && entry.started_at) {
      myRunningEntry = { id: entry.id, startedAt: entry.started_at };
    }
  }

  return {
    comments: comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      createdAt: comment.created_at,
      authorId: comment.created_by,
      authorName: nameOf(comment.created_by),
    })),
    entries: entries.map((entry) => ({
      id: entry.id,
      minutes: entry.minutes,
      startedAt: entry.started_at,
      note: entry.note,
      loggedOn: entry.logged_on,
      userId: entry.user_id,
      userName: nameOf(entry.user_id),
    })),
    loggedMinutes,
    myRunningEntry,
    blockedBy,
    blocking,
    dependencyCandidates,
  };
}
