"use server";

import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
import { assembleTaskViewTasks, type TaskDataRow } from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { TaskPriority } from "@/types/control/projects";
import type {
  TaskPatch,
  TaskStatusValue,
  TaskViewSubtask,
  TaskViewTask,
} from "@/types/control/task-view";

/**
 * Inline (no-navigation) task actions for the ClickUp-style list,
 * boards and task modal. Unlike the form actions in
 * projects/[id]/actions.ts these never redirect or revalidate: the
 * client updates optimistically and reverts when { ok: false } comes
 * back. Every action re-verifies that the task belongs to the
 * caller's active workspace before touching it.
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const STATUS_VALUES: TaskStatusValue[] = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
  "cancelled",
];
const PRIORITY_VALUES: TaskPriority[] = ["low", "medium", "high", "urgent"];

export type InlineResult = { ok: true } | { ok: false; error: string };

const SAVE_ERROR = "Could not save. Your change was undone.";

function isDateOrNull(value: string | null | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    /^\d{4}-\d{2}-\d{2}$/.test(value)
  );
}

type TaskGuardRow = {
  id: string;
  project_id: string;
  status: string;
  assigned_to: string | null;
  parent_id: string | null;
};

async function loadTaskInWorkspace(
  supabase: SupabaseServerClient,
  workspaceId: string,
  taskId: string
): Promise<TaskGuardRow | null> {
  const { data } = await supabase
    .from("tasks")
    .select("id, project_id, status, assigned_to, parent_id")
    .eq("id", taskId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return (data as TaskGuardRow | null) ?? null;
}

export async function updateTaskInline(
  taskId: string,
  patch: TaskPatch
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  const update: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (!title) return { ok: false, error: "A task needs a title." };
    update.title = title;
  }
  if (patch.description !== undefined) {
    update.description = patch.description?.trim() ? patch.description : null;
  }
  if (patch.status !== undefined) {
    if (!STATUS_VALUES.includes(patch.status)) {
      return { ok: false, error: "Unknown status." };
    }
    update.status = patch.status;
  }
  if (patch.priority !== undefined) {
    if (!PRIORITY_VALUES.includes(patch.priority)) {
      return { ok: false, error: "Unknown priority." };
    }
    update.priority = patch.priority;
  }
  if (patch.assigned_to !== undefined) {
    update.assigned_to = patch.assigned_to;
  }
  if (patch.due_date !== undefined) {
    if (!isDateOrNull(patch.due_date)) {
      return { ok: false, error: "That date looks invalid." };
    }
    update.due_date = patch.due_date;
  }
  if (patch.start_date !== undefined) {
    if (!isDateOrNull(patch.start_date)) {
      return { ok: false, error: "That date looks invalid." };
    }
    update.start_date = patch.start_date;
  }
  if (patch.estimate_minutes !== undefined) {
    const estimate = patch.estimate_minutes;
    if (
      estimate !== null &&
      (!Number.isFinite(estimate) || estimate < 0 || estimate > 100000)
    ) {
      return { ok: false, error: "That estimate looks invalid." };
    }
    update.estimate_minutes = estimate;
  }
  if (Object.keys(update).length === 0) return { ok: true };

  // An assignee must be a workspace member (or nobody).
  if (typeof update.assigned_to === "string") {
    const { data: membership } = await supabase
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", workspaceId)
      .eq("user_id", update.assigned_to)
      .maybeSingle();
    if (!membership) {
      return { ok: false, error: "That person is not in this workspace." };
    }
  }

  // The completed_at column is kept in sync by a database trigger;
  // only the status is written, exactly like the form actions.
  const { error } = await supabase
    .from("tasks")
    .update(update)
    .eq("id", taskId)
    .eq("workspace_id", workspaceId);
  if (error) return { ok: false, error: SAVE_ERROR };

  // Automation: the task entered Done (it was not already there).
  if (patch.status === "done" && existing.status !== "done") {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "task_completed",
      entityType: "task",
      entityId: taskId,
    });
  }

  // Notify a genuinely new assignee (never the actor themselves).
  const newAssignee = update.assigned_to;
  if (
    typeof newAssignee === "string" &&
    newAssignee !== existing.assigned_to &&
    newAssignee !== context.userId
  ) {
    const { data: taskRow } = await supabase
      .from("tasks")
      .select("title")
      .eq("id", taskId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    await notify(supabase, {
      workspaceId,
      userIds: [newAssignee],
      type: "task_assigned",
      title: `Task assigned: ${(taskRow?.title as string | undefined) ?? "Task"}`,
      link: `/control/projects/${existing.project_id}/tasks/${taskId}`,
    });
  }

  return { ok: true };
}

export async function quickAddTaskInline(
  projectId: string,
  title: string,
  status: TaskStatusValue,
  opts?: { assignToMe?: boolean }
): Promise<{ ok: true; task: TaskViewTask } | { ok: false; error: string }> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const trimmed = title.trim();
  if (!trimmed) return { ok: false, error: "A task needs a title." };
  if (!STATUS_VALUES.includes(status)) {
    return { ok: false, error: "Unknown status." };
  }

  const { data: project } = await supabase
    .from("projects")
    .select("id, name")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!project) {
    return { ok: false, error: "That project is not in this workspace." };
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      workspace_id: workspaceId,
      project_id: projectId,
      parent_id: null,
      title: trimmed,
      description: null,
      status,
      priority: "medium",
      assigned_to: opts?.assignToMe ? context.userId : null,
      start_date: null,
      due_date: null,
      estimate_minutes: null,
    })
    .select("*")
    .single();

  if (error || !data) return { ok: false, error: SAVE_ERROR };

  // Automation: a new task was created (same event createTask emits).
  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "task_created",
    entityType: "task",
    entityId: data.id as string,
  });

  const [task] = assembleTaskViewTasks(
    [{ ...(data as TaskDataRow), projects: { name: project.name as string } }],
    []
  );
  return { ok: true, task };
}

export async function addSubtaskInline(
  parentTaskId: string,
  title: string
): Promise<
  { ok: true; subtask: TaskViewSubtask } | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const trimmed = title.trim();
  if (!trimmed) return { ok: false, error: "A subtask needs a title." };

  const parent = await loadTaskInWorkspace(supabase, workspaceId, parentTaskId);
  if (!parent || parent.parent_id) {
    return { ok: false, error: "That task can not take subtasks." };
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      workspace_id: workspaceId,
      project_id: parent.project_id,
      parent_id: parentTaskId,
      title: trimmed,
      description: null,
      status: "todo",
      priority: "medium",
      assigned_to: null,
      start_date: null,
      due_date: null,
      estimate_minutes: null,
    })
    .select("*")
    .single();

  if (error || !data) return { ok: false, error: SAVE_ERROR };

  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "task_created",
    entityType: "task",
    entityId: data.id as string,
  });

  const row = data as TaskDataRow;
  return {
    ok: true,
    subtask: {
      id: row.id,
      parentId: parentTaskId,
      title: row.title,
      status: row.status as TaskStatusValue,
      priority: row.priority as TaskPriority,
      assignedTo: row.assigned_to,
      dueDate: row.due_date,
      estimateMinutes: row.estimate_minutes,
      createdAt: row.created_at,
    },
  };
}

export async function deleteTaskInline(taskId: string): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  // Subtasks, comments and time entries cascade from the task row.
  const { error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .eq("workspace_id", workspaceId);
  if (error) return { ok: false, error: "Could not delete. Please try again." };
  return { ok: true };
}

// =========================================================
// TASK MODAL DETAIL (comments + time, fetched when a task opens)
// =========================================================

export type TaskDetailComment = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
};

export type TaskDetailEntry = {
  id: string;
  minutes: number | null;
  startedAt: string | null;
  note: string | null;
  loggedOn: string;
  userId: string;
  userName: string;
};

export type TaskDetail = {
  comments: TaskDetailComment[];
  entries: TaskDetailEntry[];
  /** Stopped minutes across all entries. */
  loggedMinutes: number;
  /** The signed-in user's own running timer on this task, if any. */
  myRunningEntry: { id: string; startedAt: string } | null;
};

export async function getTaskDetailInline(
  taskId: string
): Promise<{ ok: true; detail: TaskDetail } | { ok: false; error: string }> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  const [{ data: commentRows }, { data: entryRows }] = await Promise.all([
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
    } else if (entry.user_id === context.userId && entry.started_at) {
      myRunningEntry = { id: entry.id, startedAt: entry.started_at };
    }
  }

  return {
    ok: true,
    detail: {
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
    },
  };
}

export async function addTaskCommentInline(
  taskId: string,
  body: string
): Promise<
  { ok: true; comment: TaskDetailComment } | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const trimmed = body.trim();
  if (!trimmed) return { ok: false, error: "Write something first." };

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  // created_by is filled by the database default (auth.uid()).
  const { data, error } = await supabase
    .from("task_comments")
    .insert({ workspace_id: workspaceId, task_id: taskId, body: trimmed })
    .select("id, body, created_at, created_by")
    .single();
  if (error || !data) return { ok: false, error: SAVE_ERROR };

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();

  return {
    ok: true,
    comment: {
      id: data.id as string,
      body: data.body as string,
      createdAt: data.created_at as string,
      authorId: data.created_by as string,
      authorName:
        (profile?.full_name as string | null)?.trim() || "Team member",
    },
  };
}

// =========================================================
// TIMER (inline variants of projects/time/actions.ts — the form
// versions redirect to the Time page, which a modal cannot use)
// =========================================================

async function closeMyRunningEntries(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  now: Date
) {
  const { data } = await supabase
    .from("time_entries")
    .select("id, started_at")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .is("minutes", null);

  for (const entry of data ?? []) {
    const started = entry.started_at ? new Date(entry.started_at) : now;
    const minutes = Math.max(
      1,
      Math.round((now.getTime() - started.getTime()) / 60000)
    );
    await supabase
      .from("time_entries")
      .update({ ended_at: now.toISOString(), minutes })
      .eq("workspace_id", workspaceId)
      .eq("id", entry.id);
  }
}

export async function startTimerInline(
  taskId: string
): Promise<
  | { ok: true; entry: { id: string; startedAt: string } }
  | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  // The timer columns arrive with the Projects depth migration; probe
  // for them so a pre-migration database gets an honest message.
  const probe = await supabase
    .from("time_entries")
    .select("id, started_at")
    .eq("workspace_id", workspaceId)
    .limit(1);
  if (probe.error) {
    return { ok: false, error: "Timers are not live on this workspace yet." };
  }

  const now = new Date();
  // One running timer per user: starting a new one closes the old one.
  await closeMyRunningEntries(supabase, workspaceId, context.userId, now);

  const payload = {
    workspace_id: workspaceId,
    task_id: taskId,
    user_id: context.userId,
    started_at: now.toISOString(),
    minutes: null,
    logged_on: now.toISOString().slice(0, 10),
  };
  let { data, error } = await supabase
    .from("time_entries")
    .insert({ ...payload, billable: true })
    .select("id, started_at")
    .single();
  if (error) {
    // billable arrives with the same migration; retry without it.
    ({ data, error } = await supabase
      .from("time_entries")
      .insert(payload)
      .select("id, started_at")
      .single());
  }
  if (error || !data) {
    return { ok: false, error: "Could not start the timer." };
  }

  return {
    ok: true,
    entry: {
      id: data.id as string,
      startedAt: (data.started_at as string | null) ?? now.toISOString(),
    },
  };
}

export async function stopTimerInline(
  entryId: string
): Promise<{ ok: true; minutes: number } | { ok: false; error: string }> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data } = await supabase
    .from("time_entries")
    .select("id, user_id, minutes, started_at")
    .eq("workspace_id", workspaceId)
    .eq("id", entryId)
    .maybeSingle();

  const entry = data as {
    id: string;
    user_id: string;
    minutes: number | null;
    started_at: string | null;
  } | null;

  if (!entry) return { ok: false, error: "That timer is already gone." };
  // A timer belongs to its owner — nobody else can stop it.
  if (entry.user_id !== context.userId) {
    return { ok: false, error: "That timer belongs to someone else." };
  }
  if (entry.minutes != null) {
    return { ok: true, minutes: entry.minutes };
  }

  const now = new Date();
  const started = entry.started_at ? new Date(entry.started_at) : now;
  const minutes = Math.max(
    1,
    Math.round((now.getTime() - started.getTime()) / 60000)
  );
  const { error } = await supabase
    .from("time_entries")
    .update({ ended_at: now.toISOString(), minutes })
    .eq("workspace_id", workspaceId)
    .eq("id", entry.id);
  if (error) return { ok: false, error: "Could not stop the timer." };
  return { ok: true, minutes };
}
