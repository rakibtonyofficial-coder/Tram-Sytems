"use server";

import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
import {
  assembleTaskViewTasks,
  loadTaskDetail,
  type TaskDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { TaskPriority } from "@/types/control/projects";
import {
  blocksToPlainText,
  parseTaskBlocks,
  type TaskBlock,
  type TaskDependencyRef,
  type TaskDetail,
  type TaskDetailComment,
  type TaskDetailEntry,
  type TaskPatch,
  type TaskStatusValue,
  type TaskCustomFieldValues,
  type TaskCustomFieldDefinition,
  type TaskTypeOption,
  type TaskViewSubtask,
  type TaskViewTask,
} from "@/types/control/task-view";

export type {
  TaskDependencyRef,
  TaskDetail,
  TaskDetailComment,
  TaskDetailEntry,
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

export async function getTaskFieldConfigInline(): Promise<{
  ok: boolean;
  canManage: boolean;
  taskTypes: TaskTypeOption[];
  customFields: TaskCustomFieldDefinition[];
}> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const [{ data: typeRows, error: typeError }, { data: fieldRows, error: fieldError }] =
    await Promise.all([
      supabase
        .from("task_types")
        .select("id, name, color")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("task_custom_field_definitions")
        .select("id, name, field_type, task_type_id, options, position")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .order("name", { ascending: true }),
    ]);
  return {
    ok: !typeError && !fieldError,
    canManage: ["owner", "admin", "manager"].includes(context.role),
    taskTypes: (typeRows ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      color: row.color as string,
    })),
    customFields: (fieldRows ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
      fieldType: row.field_type as TaskCustomFieldDefinition["fieldType"],
      taskTypeId: row.task_type_id as string | null,
      options: Array.isArray(row.options)
        ? row.options.filter((option): option is string => typeof option === "string")
        : [],
      position: row.position as number,
    })),
  };
}

export async function createTaskCustomFieldInline(input: {
  name: string;
  fieldType: TaskCustomFieldDefinition["fieldType"];
  options?: string[];
  taskTypeId?: string | null;
}): Promise<{ ok: true; fieldId: string } | { ok: false; error: string }> {
  const context = await getWorkspaceContext();
  if (!("owner admin manager".split(" ").includes(context.role))) {
    return { ok: false, error: "Only workspace managers can add task properties." };
  }
  const name = input.name.trim().slice(0, 80);
  const supportedTypes: TaskCustomFieldDefinition["fieldType"][] = ["text", "number", "date", "checkbox", "dropdown", "multi_select", "url", "email", "phone"];
  if (!name || !supportedTypes.includes(input.fieldType)) {
    return { ok: false, error: "Enter a property name and choose a supported type." };
  }
  const needsOptions =
    input.fieldType === "dropdown" || input.fieldType === "multi_select";
  const options = needsOptions
    ? (input.options ?? []).map((option) => option.trim().slice(0, 80)).filter(Boolean).slice(0, 50)
    : [];
  if (needsOptions && options.length === 0) {
    return { ok: false, error: "Add at least one option for a select property." };
  }
  const { data, error } = await (await createClient())
    .from("task_custom_field_definitions")
    .insert({
      workspace_id: context.workspace.id,
      name,
      field_type: input.fieldType,
      task_type_id: input.taskTypeId ?? null,
      options,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "Could not add this property. Please try again." };
  return { ok: true, fieldId: data.id as string };
}

export async function renameTaskCustomFieldInline(input: {
  fieldId: string;
  name: string;
}): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  if (!["owner", "admin", "manager"].includes(context.role)) {
    return { ok: false, error: "Only workspace managers can rename task properties." };
  }
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Enter a property name." };
  const { error } = await (await createClient())
    .from("task_custom_field_definitions")
    .update({ name })
    .eq("id", input.fieldId)
    .eq("workspace_id", context.workspace.id);
  if (error) return { ok: false, error: "Could not rename this property. Please try again." };
  return { ok: true };
}

export async function deleteTaskCustomFieldInline(
  fieldId: string
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  if (!["owner", "admin", "manager"].includes(context.role)) {
    return { ok: false, error: "Only workspace managers can delete task properties." };
  }
  const { error } = await (await createClient())
    .from("task_custom_field_definitions")
    .delete()
    .eq("id", fieldId)
    .eq("workspace_id", context.workspace.id);
  if (error) return { ok: false, error: "Could not delete this property. Please try again." };
  return { ok: true };
}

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
  task_type_id: string | null;
  custom_field_values: TaskCustomFieldValues | null;
};

async function loadTaskInWorkspace(
  supabase: SupabaseServerClient,
  workspaceId: string,
  taskId: string
): Promise<TaskGuardRow | null> {
  const { data } = await supabase
    .from("tasks")
    .select("id, project_id, status, assigned_to, parent_id, task_type_id, custom_field_values")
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
  if (patch.icon !== undefined) {
    const icon = patch.icon?.trim() ?? null;
    if (icon !== null && (icon.length === 0 || icon.length > 16)) {
      return { ok: false, error: "That icon looks invalid." };
    }
    update.icon = icon;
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
  if (patch.task_type_id !== undefined) {
    const typeId = patch.task_type_id;
    if (typeId !== null) {
      const { data: taskType, error: typeError } = await supabase
        .from("task_types")
        .select("id")
        .eq("id", typeId)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (typeError || !taskType) {
        return { ok: false, error: "That task type is not available." };
      }
    }
    update.task_type_id = typeId;
  }
  if (patch.custom_field_values !== undefined) {
    const values = patch.custom_field_values as TaskCustomFieldValues;
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      return { ok: false, error: "Custom field values are invalid." };
    }
    const { data: definitions, error: definitionsError } = await supabase
      .from("task_custom_field_definitions")
      .select("id, task_type_id, field_type, options")
      .eq("workspace_id", workspaceId);
    if (definitionsError) {
      return { ok: false, error: "Could not load the workspace task fields." };
    }
    const definitionsById = new Map(
      (definitions ?? []).map((definition) => [definition.id as string, definition])
    );
    const cleanValues: TaskCustomFieldValues = {};
    for (const [fieldId, value] of Object.entries(values)) {
      const definition = definitionsById.get(fieldId);
      if (!definition || value === null) continue;
      const targetTypeId = update.task_type_id !== undefined
        ? (update.task_type_id as string | null)
        : existing.task_type_id;
      if (definition.task_type_id && definition.task_type_id !== targetTypeId) {
        const existingValue = existing.custom_field_values?.[fieldId];
        const unchanged = Array.isArray(existingValue) || Array.isArray(value)
          ? JSON.stringify(existingValue ?? null) === JSON.stringify(value ?? null)
          : existingValue === value;
        if (unchanged) {
          cleanValues[fieldId] = value;
          continue;
        }
        return { ok: false, error: "That field is only available for a different task type." };
      }
      const fieldType = definition.field_type as string;
      const options = Array.isArray(definition.options)
        ? (definition.options as unknown[]).filter(
            (option): option is string => typeof option === "string"
          )
        : [];
      const valid =
        (fieldType === "text" && typeof value === "string" && value.length <= 3000) ||
        ((fieldType === "url" || fieldType === "email" || fieldType === "phone") &&
          typeof value === "string" &&
          value.length <= 3000) ||
        (fieldType === "number" && typeof value === "number" && Number.isFinite(value)) ||
        (fieldType === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) ||
        (fieldType === "checkbox" && typeof value === "boolean") ||
        (fieldType === "dropdown" && typeof value === "string" && options.includes(value)) ||
        (fieldType === "multi_select" &&
          Array.isArray(value) &&
          value.length <= 50 &&
          value.every(
            (item) => typeof item === "string" && options.includes(item)
          ) &&
          new Set(value).size === value.length);
      if (!valid) {
        return { ok: false, error: "One of the custom field values is invalid." };
      }
      cleanValues[fieldId] = value;
    }
    update.custom_field_values = cleanValues;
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

/**
 * Save a task's Notion-style content blocks (the block editor on
 * the task's own page). Validates the block list defensively, then
 * writes blocks AND the derived plain-text description in one
 * update so list previews/search keep matching the page content.
 * Like the project Docs autosave, this emits no automation event.
 */
export async function updateTaskBlocksInline(
  taskId: string,
  blocks: TaskBlock[]
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }
  if (!Array.isArray(blocks) || blocks.length > 500) {
    return { ok: false, error: "That content looks invalid." };
  }
  const clean = parseTaskBlocks(blocks);
  if (clean.length !== blocks.length) {
    return { ok: false, error: "That content looks invalid." };
  }
  for (const block of clean) {
    if ((block.text ?? "").length > 5000) {
      return { ok: false, error: "A block is too long." };
    }
  }
  const plainText = blocksToPlainText(clean);
  const { error } = await supabase
    .from("tasks")
    .update({
      blocks: clean,
      description: plainText ? plainText : null,
    })
    .eq("id", taskId)
    .eq("workspace_id", workspaceId);
  if (error) return { ok: false, error: SAVE_ERROR };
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
// TASK DETAIL (comments + time + dependencies, fetched when a
// task opens — the loading itself lives in lib/control/task-data)
// =========================================================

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

  const detail = await loadTaskDetail(supabase, workspaceId, context.userId, {
    id: existing.id,
    project_id: existing.project_id,
  });
  return { ok: true, detail };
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

// =========================================================
// DEPENDENCIES (task_dependencies: task_id is blocked by
// depends_on_task_id — the inline counterpart of the legacy
// addDependency form action in projects/[id]/actions.ts)
// =========================================================

export async function addDependencyInline(
  taskId: string,
  blockerId: string
): Promise<
  { ok: true; blocker: TaskDependencyRef } | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  if (taskId === blockerId) {
    return { ok: false, error: "A task cannot block itself." };
  }
  const [task, blocker] = await Promise.all([
    loadTaskInWorkspace(supabase, workspaceId, taskId),
    loadTaskInWorkspace(supabase, workspaceId, blockerId),
  ]);
  if (!task || !blocker) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }
  // The picker only offers same-project tasks; enforce it here too
  // so a dependency never spans projects.
  if (task.project_id !== blocker.project_id) {
    return { ok: false, error: "Blockers must be in the same project." };
  }

  const { data: blockerRow } = await supabase
    .from("tasks")
    .select("id, title, status, project_id")
    .eq("id", blockerId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!blockerRow) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  // A duplicate violates the primary key; like the legacy action,
  // that simply means the dependency already exists.
  await supabase.from("task_dependencies").insert({
    workspace_id: workspaceId,
    task_id: taskId,
    depends_on_task_id: blockerId,
  });

  return {
    ok: true,
    blocker: {
      id: blockerRow.id as string,
      title: blockerRow.title as string,
      status: blockerRow.status as TaskStatusValue,
      projectId: blockerRow.project_id as string,
    },
  };
}

export async function removeDependencyInline(
  taskId: string,
  blockerId: string
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  const { error } = await supabase
    .from("task_dependencies")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("task_id", taskId)
    .eq("depends_on_task_id", blockerId);
  if (error) return { ok: false, error: SAVE_ERROR };
  return { ok: true };
}

// =========================================================
// DUPLICATE (deep copy: task + subtasks, same project/status)
// =========================================================

export async function duplicateTaskInline(
  taskId: string
): Promise<{ ok: true; task: TaskViewTask } | { ok: false; error: string }> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: sourceData } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!sourceData) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }
  const source = sourceData as TaskDataRow;

  const copyFields = (row: TaskDataRow, parentId: string | null) => ({
    workspace_id: workspaceId,
    project_id: row.project_id,
    parent_id: parentId,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assigned_to: row.assigned_to,
    start_date: row.start_date,
    due_date: row.due_date,
    estimate_minutes: row.estimate_minutes,
    position: row.position,
    task_type_id: row.task_type_id ?? null,
    custom_field_values: row.custom_field_values ?? {},
  });

  const { data: copyData, error } = await supabase
    .from("tasks")
    .insert({
      ...copyFields(source, source.parent_id),
      title: `${source.title} copy`,
    })
    .select("*")
    .single();
  if (error || !copyData) return { ok: false, error: SAVE_ERROR };
  const copy = copyData as TaskDataRow;

  // Subtasks ride along (top-level tasks only — a subtask has none).
  let subCopies: TaskDataRow[] = [];
  if (!source.parent_id) {
    const { data: subRows } = await supabase
      .from("tasks")
      .select("*")
      .eq("parent_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    const subs = (subRows ?? []) as unknown as TaskDataRow[];
    if (subs.length > 0) {
      const { data: inserted } = await supabase
        .from("tasks")
        .insert(subs.map((sub) => copyFields(sub, copy.id)))
        .select("*");
      subCopies = (inserted ?? []) as unknown as TaskDataRow[];
    }
  }

  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "task_created",
    entityType: "task",
    entityId: copy.id,
  });

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", source.project_id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  const [task] = assembleTaskViewTasks(
    [
      {
        ...copy,
        projects: project ? { name: project.name as string } : null,
      },
      ...subCopies,
    ],
    []
  );
  return { ok: true, task };
}

// =========================================================
// COMMENT EDIT / DELETE (own comments only)
// =========================================================

async function loadOwnComment(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  commentId: string
): Promise<{ id: string; task_id: string } | null> {
  const { data } = await supabase
    .from("task_comments")
    .select("id, task_id, created_by")
    .eq("id", commentId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data || (data.created_by as string) !== userId) return null;
  return { id: data.id as string, task_id: data.task_id as string };
}

export async function editTaskCommentInline(
  commentId: string,
  body: string
): Promise<
  { ok: true; comment: TaskDetailComment } | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const trimmed = body.trim();
  if (!trimmed) return { ok: false, error: "A comment cannot be empty." };

  const own = await loadOwnComment(
    supabase,
    workspaceId,
    context.userId,
    commentId
  );
  if (!own) {
    return { ok: false, error: "You can only edit your own comments." };
  }

  const { data, error } = await supabase
    .from("task_comments")
    .update({ body: trimmed })
    .eq("id", commentId)
    .eq("workspace_id", workspaceId)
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

export async function deleteTaskCommentInline(
  commentId: string
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const own = await loadOwnComment(
    supabase,
    workspaceId,
    context.userId,
    commentId
  );
  if (!own) {
    return { ok: false, error: "You can only delete your own comments." };
  }

  const { error } = await supabase
    .from("task_comments")
    .delete()
    .eq("id", commentId)
    .eq("workspace_id", workspaceId);
  if (error) return { ok: false, error: SAVE_ERROR };
  return { ok: true };
}

// =========================================================
// MANUAL TIME ENTRY (inline variant of the logTime form action
// in projects/[id]/actions.ts — same insert semantics)
// =========================================================

export async function logTimeInline(
  taskId: string,
  minutes: number,
  note?: string
): Promise<
  { ok: true; entry: TaskDetailEntry } | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 100000) {
    return { ok: false, error: "Enter a valid number of minutes." };
  }

  const existing = await loadTaskInWorkspace(supabase, workspaceId, taskId);
  if (!existing) {
    return { ok: false, error: "That task is no longer in this workspace." };
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("time_entries")
    .insert({
      workspace_id: workspaceId,
      task_id: taskId,
      user_id: context.userId,
      minutes: Math.round(minutes),
      note: note?.trim() ? note.trim() : null,
      logged_on: today,
    })
    .select("id, minutes, started_at, note, logged_on, user_id")
    .single();
  if (error || !data) return { ok: false, error: SAVE_ERROR };

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();

  return {
    ok: true,
    entry: {
      id: data.id as string,
      minutes: data.minutes as number,
      startedAt: (data.started_at as string | null) ?? null,
      note: (data.note as string | null) ?? null,
      loggedOn: data.logged_on as string,
      userId: data.user_id as string,
      userName:
        (profile?.full_name as string | null)?.trim() || "Team member",
    },
  };
}
