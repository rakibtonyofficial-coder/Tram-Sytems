"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notify } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type ProjectStatus,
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

function projectStatus(value: string | null): ProjectStatus {
  return (PROJECT_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as ProjectStatus)
    : "planning";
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

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/projects?error=missing-id");
  }

  const { error } = await supabase
    .from("projects")
    .update({
      name: text(formData, "name"),
      description: text(formData, "description"),
      status: projectStatus(text(formData, "status")),
      start_date: text(formData, "start_date"),
      due_date: text(formData, "due_date"),
      company_id: text(formData, "company_id"),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${projectPath(id)}?error=update-failed`);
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

  // The completed_at column is kept in sync by a database trigger.
  await supabase
    .from("tasks")
    .update({ status: taskStatus(status) })
    .eq("id", taskId)
    .eq("workspace_id", context.workspace.id);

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
  // (and notified) after the update succeeds.
  const { data: previous } = await supabase
    .from("tasks")
    .select("assigned_to")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  const newAssignee = text(formData, "assigned_to");

  const { error } = await supabase
    .from("tasks")
    .update({
      title,
      description: text(formData, "description"),
      status: taskStatus(text(formData, "status")),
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
