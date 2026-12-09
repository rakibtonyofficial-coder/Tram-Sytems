"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from "@/types/control/projects";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function intOrNull(formData: FormData, key: string): number | null {
  const raw = text(formData, key);
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function taskStatus(value: string | null): TaskStatus {
  return TASK_STATUSES.some((status) => status.value === value)
    ? (value as TaskStatus)
    : "todo";
}

function taskPriority(value: string | null): TaskPriority {
  return (TASK_PRIORITIES as readonly string[]).includes(value ?? "")
    ? (value as TaskPriority)
    : "medium";
}

// Projects depth (migration 20261207003000): wider status set plus
// priority / budget / currency / manager columns. The shared
// PROJECT_STATUSES list predates the migration, so the widened values
// are validated locally here.
const PROJECT_STATUS_VALUES = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
] as const;

const PROJECT_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

const PROJECT_CURRENCIES = ["EUR", "USD", "BDT"] as const;

function projectStatusValue(value: string | null): string {
  return (PROJECT_STATUS_VALUES as readonly string[]).includes(value ?? "")
    ? (value as string)
    : "planning";
}

function projectPriority(value: string | null): string {
  return (PROJECT_PRIORITIES as readonly string[]).includes(value ?? "")
    ? (value as string)
    : "medium";
}

function projectCurrency(value: string | null): string {
  return (PROJECT_CURRENCIES as readonly string[]).includes(value ?? "")
    ? (value as string)
    : "EUR";
}

function numberOrNull(formData: FormData, key: string): number | null {
  const raw = text(formData, key);
  if (!raw) return null;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function projectPath(projectId: string): string {
  return `/control/projects/${projectId}`;
}

function taskPath(projectId: string, taskId: string): string {
  return `/control/projects/${projectId}/tasks/${taskId}`;
}

export async function updateProject(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/projects?error=missing-id");
  }

  const submittedStatus = projectStatusValue(text(formData, "status"));
  // The header now edits name/status/priority/manager/client/dates
  // inline, so the remaining "Budget & description" form submits only
  // its own fields — absent fields must be left untouched, not nulled.
  const hasStatus = formData.has("status");

  // Automation needs the BEFORE status; read it defensively so a
  // failed read can never break the edit (it only skips the event).
  let previousStatus: string | null = null;
  try {
    const { data: existing } = await supabase
      .from("projects")
      .select("status")
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    previousStatus = (existing?.status as string | undefined) ?? null;
  } catch {
    previousStatus = null;
  }
  // The status the update actually writes (the pre-depth-migration
  // fallback below may substitute the current status).
  let writtenStatus = submittedStatus;

  const basePayload: Record<string, unknown> = {
    name: text(formData, "name"),
    description: text(formData, "description"),
    status: submittedStatus,
    start_date: text(formData, "start_date"),
    due_date: text(formData, "due_date"),
    company_id: text(formData, "company_id"),
  };

  // Projects-depth fields (priority / budget / currency / manager).
  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    priority: projectPriority(text(formData, "priority")),
    budget: numberOrNull(formData, "budget"),
    currency: projectCurrency(text(formData, "currency")),
    manager_id: text(formData, "manager_id"),
  };

  // Partial submits (see hasStatus note above): prune any field the
  // form did not include so it keeps its stored value.
  for (const key of [
    "name",
    "description",
    "status",
    "start_date",
    "due_date",
    "company_id",
    "priority",
    "budget",
    "currency",
    "manager_id",
  ]) {
    if (!formData.has(key)) {
      delete basePayload[key];
      delete extendedPayload[key];
    }
  }
  if (!hasStatus) {
    writtenStatus = previousStatus ?? submittedStatus;
  }

  let { error } = await supabase
    .from("projects")
    .update(extendedPayload)
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    // Projects-depth migration not live yet — retry with the core
    // fields only, so editing a project keeps working. A status from
    // the widened set is not valid before the migration either, so
    // fall back to the project's current status in that case.
    const { data: current } = await supabase
      .from("projects")
      .select("status")
      .eq("id", id)
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    const legacyStatus = (PROJECT_STATUSES as readonly string[]).includes(
      submittedStatus
    )
      ? submittedStatus
      : ((current?.status as string | undefined) ?? "planning");
    if (hasStatus) {
      writtenStatus = legacyStatus;
    }

    ({ error } = await supabase
      .from("projects")
      .update(
        hasStatus ? { ...basePayload, status: legacyStatus } : basePayload
      )
      .eq("id", id)
      .eq("workspace_id", workspaceId));
  }

  if (error) {
    redirect(`${projectPath(id)}?error=update-failed`);
  }

  // Automation: the project's status actually changed.
  if (previousStatus !== null && previousStatus !== writtenStatus) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "project_status_changed",
      entityType: "project",
      entityId: id,
    });
  }

  revalidatePath("/control/projects");
  revalidatePath(projectPath(id));
  redirect(projectPath(id));
}

export async function createTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const title = text(formData, "title");
  if (!projectId) {
    redirect("/control/projects");
  }
  if (!title) {
    redirect(`${projectPath(projectId)}?error=missing-title`);
  }

  const parentId = text(formData, "parent_id");
  const assignedTo = text(formData, "assigned_to");

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      workspace_id: context.workspace.id,
      project_id: projectId,
      parent_id: parentId,
      title,
      description: text(formData, "description"),
      status: taskStatus(text(formData, "status")),
      priority: taskPriority(text(formData, "priority")),
      assigned_to: assignedTo,
      start_date: text(formData, "start_date"),
      due_date: text(formData, "due_date"),
      estimate_minutes: intOrNull(formData, "estimate_minutes"),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(
      parentId
        ? `${taskPath(projectId, parentId)}?error=create-failed`
        : `${projectPath(projectId)}?error=create-failed`
    );
  }

  // Automation: a new task was created.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "task_created",
    entityType: "task",
    entityId: data.id as string,
  });

  // Notify the assignee (never the actor themselves). Best-effort:
  // notify() swallows its own failures.
  if (assignedTo && assignedTo !== context.userId) {
    await notify(supabase, {
      workspaceId: context.workspace.id,
      userIds: [assignedTo],
      type: "task_assigned",
      title: `Task assigned: ${title}`,
      link: taskPath(projectId, data.id as string),
    });
  }

  revalidatePath(projectPath(projectId));
  revalidatePath("/control/tasks");
  redirect(parentId ? taskPath(projectId, parentId) : projectPath(projectId));
}

export async function moveTask(formData: FormData) {
  const taskId = text(formData, "task_id");
  const projectId = text(formData, "project_id");
  const status = text(formData, "status");
  if (!taskId || !status) {
    return;
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const nextStatus = taskStatus(status);

  // Automation needs the BEFORE status; read it defensively so a
  // failed read can never break the move (it only skips the event).
  let previousStatus: string | null = null;
  if (nextStatus === "done") {
    try {
      const { data: existing } = await supabase
        .from("tasks")
        .select("status")
        .eq("id", taskId)
        .eq("workspace_id", context.workspace.id)
        .maybeSingle();
      previousStatus = (existing?.status as string | undefined) ?? null;
    } catch {
      previousStatus = null;
    }
  }

  // The completed_at column is kept in sync by a database trigger.
  await supabase
    .from("tasks")
    .update({ status: nextStatus })
    .eq("id", taskId)
    .eq("workspace_id", context.workspace.id);

  // Automation: the move took the task into Done (not already there).
  if (nextStatus === "done" && previousStatus !== null && previousStatus !== "done") {
    await emitAutomationEvent(supabase, {
      workspaceId: context.workspace.id,
      userId: context.userId,
      trigger: "task_completed",
      entityType: "task",
      entityId: taskId,
    });
  }

  if (projectId) {
    revalidatePath(projectPath(projectId));
    revalidatePath(taskPath(projectId, taskId));
  }
  revalidatePath("/control/tasks");
}

export async function updateTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  const projectId = text(formData, "project_id");
  if (!id || !projectId) {
    redirect("/control/projects");
  }

  const title = text(formData, "title");
  if (!title) {
    redirect(`${taskPath(projectId, id)}?error=missing-title`);
  }

  // Remember the current assignee so a reassignment can be detected
  // (and notified) after the update succeeds. The current status rides
  // along so a transition into Done can be detected for automation.
  const { data: previous } = await supabase
    .from("tasks")
    .select("assigned_to, status")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  const newAssignee = text(formData, "assigned_to");
  const newStatus = taskStatus(text(formData, "status"));

  const { error } = await supabase
    .from("tasks")
    .update({
      title,
      description: text(formData, "description"),
      status: newStatus,
      priority: taskPriority(text(formData, "priority")),
      assigned_to: newAssignee,
      start_date: text(formData, "start_date"),
      due_date: text(formData, "due_date"),
      estimate_minutes: intOrNull(formData, "estimate_minutes"),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${taskPath(projectId, id)}?error=update-failed`);
  }

  // Automation: this edit took the task into Done (not already there).
  if (
    newStatus === "done" &&
    previous &&
    (previous.status as string | undefined) !== "done"
  ) {
    await emitAutomationEvent(supabase, {
      workspaceId: context.workspace.id,
      userId: context.userId,
      trigger: "task_completed",
      entityType: "task",
      entityId: id,
    });
  }

  // Notify only on an actual change of assignee, and never the actor.
  if (
    newAssignee &&
    newAssignee !== (previous?.assigned_to ?? null) &&
    newAssignee !== context.userId
  ) {
    await notify(supabase, {
      workspaceId: context.workspace.id,
      userIds: [newAssignee],
      type: "task_assigned",
      title: `Task assigned: ${title}`,
      link: taskPath(projectId, id),
    });
  }

  revalidatePath(projectPath(projectId));
  revalidatePath(taskPath(projectId, id));
  revalidatePath("/control/tasks");
  redirect(taskPath(projectId, id));
}

export async function addComment(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = text(formData, "task_id");
  const projectId = text(formData, "project_id");
  const body = text(formData, "body");
  if (!taskId || !projectId) {
    redirect("/control/projects");
  }
  if (!body) {
    redirect(taskPath(projectId, taskId));
  }

  // created_by is filled by the database default (auth.uid()).
  await supabase.from("task_comments").insert({
    workspace_id: context.workspace.id,
    task_id: taskId,
    body,
  });

  revalidatePath(taskPath(projectId, taskId));
  redirect(taskPath(projectId, taskId));
}

export async function logTime(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = text(formData, "task_id");
  const projectId = text(formData, "project_id");
  if (!taskId || !projectId) {
    redirect("/control/projects");
  }

  const minutes = intOrNull(formData, "minutes");
  if (!minutes || minutes <= 0) {
    redirect(`${taskPath(projectId, taskId)}?error=invalid-minutes`);
  }

  const loggedOn = text(formData, "logged_on");

  // user_id is filled by the database default (auth.uid()). logged_on is
  // only sent when provided, so the CURRENT_DATE default applies otherwise.
  await supabase.from("time_entries").insert({
    workspace_id: context.workspace.id,
    task_id: taskId,
    minutes,
    note: text(formData, "note"),
    ...(loggedOn ? { logged_on: loggedOn } : {}),
  });

  revalidatePath(taskPath(projectId, taskId));
  revalidatePath(projectPath(projectId));
  redirect(taskPath(projectId, taskId));
}

// =========================================================
// PROJECT MILESTONES (projects-depth migration)
// =========================================================

export async function addMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const name = text(formData, "name");
  if (!projectId) {
    redirect("/control/projects");
  }
  if (!name) {
    redirect(`${projectPath(projectId)}?error=missing-milestone-name`);
  }

  // created_by is filled by the database default (auth.uid()).
  const { error } = await supabase.from("project_milestones").insert({
    workspace_id: context.workspace.id,
    project_id: projectId,
    name,
    due_date: text(formData, "due_date"),
  });

  if (error) {
    redirect(`${projectPath(projectId)}?error=milestone-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

export async function toggleMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const milestoneId = text(formData, "milestone_id");
  if (!projectId || !milestoneId) {
    redirect("/control/projects");
  }

  const complete = text(formData, "complete") === "1";

  const { error } = await supabase
    .from("project_milestones")
    .update({ completed_at: complete ? new Date().toISOString() : null })
    .eq("id", milestoneId)
    .eq("project_id", projectId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${projectPath(projectId)}?error=milestone-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

export async function deleteMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const milestoneId = text(formData, "milestone_id");
  if (!projectId || !milestoneId) {
    redirect("/control/projects");
  }

  const { error } = await supabase
    .from("project_milestones")
    .delete()
    .eq("id", milestoneId)
    .eq("project_id", projectId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${projectPath(projectId)}?error=milestone-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

// =========================================================
// PROJECT MEMBERS (projects-depth migration)
// =========================================================

export async function addProjectMember(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const projectId = text(formData, "project_id");
  const userId = text(formData, "user_id");
  if (!projectId) {
    redirect("/control/projects");
  }
  if (!userId) {
    redirect(`${projectPath(projectId)}?error=missing-member`);
  }

  // Only workspace members can be added to a project.
  const { data: membership } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!membership) {
    redirect(`${projectPath(projectId)}?error=not-a-member`);
  }

  // A duplicate add violates the primary key; that is fine, the member
  // is already on the project, so the error is intentionally ignored
  // (same pattern as task dependencies).
  await supabase.from("project_members").insert({
    workspace_id: workspaceId,
    project_id: projectId,
    user_id: userId,
  });

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

export async function removeProjectMember(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const userId = text(formData, "user_id");
  if (!projectId || !userId) {
    redirect("/control/projects");
  }

  const { error } = await supabase
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${projectPath(projectId)}?error=member-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

// =========================================================
// PROJECT FILES (projects-depth migration + storage bucket)
// =========================================================

const PROJECT_FILES_BUCKET = "project-files";
const MAX_PROJECT_FILE_BYTES = 10 * 1024 * 1024; // ~10 MB

// Strip any path components and characters that are unsafe in a
// storage key, keeping a readable base name + extension.
function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^\.+/, "")
    .replace(/^-+/, "");
  return cleaned.length > 0 ? cleaned : "file";
}

export async function uploadProjectFile(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const projectId = text(formData, "project_id");
  if (!projectId) {
    redirect("/control/projects");
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(`${projectPath(projectId)}?error=missing-file`);
  }
  if (file.size > MAX_PROJECT_FILE_BYTES) {
    redirect(`${projectPath(projectId)}?error=file-too-large`);
  }

  const displayName =
    file.name.split(/[\\/]/).pop()?.trim() || "Untitled file";
  const storagePath = `${workspaceId}/${projectId}/${Date.now()}-${sanitizeFilename(file.name)}`;

  const { error: uploadError } = await supabase.storage
    .from(PROJECT_FILES_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    redirect(`${projectPath(projectId)}?error=upload-failed`);
  }

  // uploaded_by is filled by the database default (auth.uid()).
  const { error: insertError } = await supabase.from("project_files").insert({
    workspace_id: workspaceId,
    project_id: projectId,
    name: displayName,
    storage_path: storagePath,
    size_bytes: file.size,
    content_type: file.type || null,
  });

  if (insertError) {
    // Do not leave an orphaned object behind when the row fails.
    await supabase.storage.from(PROJECT_FILES_BUCKET).remove([storagePath]);
    redirect(`${projectPath(projectId)}?error=upload-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

export async function deleteProjectFile(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const projectId = text(formData, "project_id");
  const fileId = text(formData, "file_id");
  if (!projectId || !fileId) {
    redirect("/control/projects");
  }

  const { data: row } = await supabase
    .from("project_files")
    .select("storage_path")
    .eq("id", fileId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!row) {
    redirect(`${projectPath(projectId)}?error=file-not-found`);
  }

  // Remove the storage object first so a failed row delete cannot
  // leave a downloadable file without a record.
  await supabase.storage
    .from(PROJECT_FILES_BUCKET)
    .remove([row.storage_path as string]);

  const { error } = await supabase
    .from("project_files")
    .delete()
    .eq("id", fileId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${projectPath(projectId)}?error=file-delete-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

// =========================================================
// DELIVERABLE REVIEWS (portal-upgrade migration) — submit a
// piece of work for the client's portal approval. The row
// is written under the member's own RLS; the client decides
// through the decide_portal_review RPC. Until the migration
// runs, the insert fails and the page shows its generic
// error, while the panel itself renders a migration note.
// =========================================================

export async function submitDeliverableForReview(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const projectId = text(formData, "project_id");
  if (!projectId) {
    redirect("/control/projects");
  }

  const title = text(formData, "title");
  if (!title) {
    redirect(`${projectPath(projectId)}?error=review-title-required`);
  }

  const note = text(formData, "note");
  const taskId = text(formData, "task_id");

  // A linked task must belong to this project — never trust
  // the submitted id on its own.
  if (taskId) {
    const { data: taskRow } = await supabase
      .from("tasks")
      .select("id")
      .eq("id", taskId)
      .eq("project_id", projectId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!taskRow) {
      redirect(`${projectPath(projectId)}?error=review-task-invalid`);
    }
  }

  const { error } = await supabase.from("deliverable_reviews").insert({
    workspace_id: workspaceId,
    project_id: projectId,
    task_id: taskId,
    title,
    note,
  });

  if (error) {
    redirect(`${projectPath(projectId)}?error=review-failed`);
  }

  revalidatePath(projectPath(projectId));
  redirect(projectPath(projectId));
}

export async function addDependency(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = text(formData, "task_id");
  const projectId = text(formData, "project_id");
  const dependsOnTaskId = text(formData, "depends_on_task_id");
  if (!taskId || !projectId) {
    redirect("/control/projects");
  }
  if (!dependsOnTaskId || dependsOnTaskId === taskId) {
    redirect(taskPath(projectId, taskId));
  }

  // A duplicate dependency violates the primary key; that is fine, the
  // dependency already exists, so the error is intentionally ignored.
  await supabase.from("task_dependencies").insert({
    workspace_id: context.workspace.id,
    task_id: taskId,
    depends_on_task_id: dependsOnTaskId,
  });

  revalidatePath(taskPath(projectId, taskId));
  redirect(taskPath(projectId, taskId));
}
