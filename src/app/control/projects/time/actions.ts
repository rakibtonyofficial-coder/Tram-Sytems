"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

const TIME_PATH = "/control/projects/time";
const PRIVILEGED_ROLES = ["owner", "admin", "manager"];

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

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function isDateString(value: string | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function mondayOf(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  const diff = (date.getUTCDay() + 6) % 7; // days since Monday
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

function taskPath(projectId: string, taskId: string): string {
  return `/control/projects/${projectId}/tasks/${taskId}`;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Close every running entry for the user (minutes IS NULL marks a live
// timer), stamping ended_at and the elapsed whole minutes, minimum 1.
async function closeRunningEntries(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  now: Date,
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
      Math.round((now.getTime() - started.getTime()) / 60000),
    );
    await supabase
      .from("time_entries")
      .update({ ended_at: now.toISOString(), minutes })
      .eq("workspace_id", workspaceId)
      .eq("id", entry.id);
  }
}

export async function startTimer(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = text(formData, "task_id");
  if (!taskId) {
    redirect(`${TIME_PATH}?error=invalid-task`);
  }

  const { data: task } = await supabase
    .from("tasks")
    .select("id, project_id")
    .eq("workspace_id", context.workspace.id)
    .eq("id", taskId)
    .maybeSingle();

  if (!task) {
    redirect(`${TIME_PATH}?error=invalid-task`);
  }

  // The timer columns (started_at, nullable minutes) arrive with the
  // Projects depth migration. Probe for them so a pre-migration database
  // gets an honest notice instead of a broken insert.
  const probe = await supabase
    .from("time_entries")
    .select("id, started_at")
    .eq("workspace_id", context.workspace.id)
    .limit(1);

  if (probe.error) {
    redirect(`${TIME_PATH}?error=timer-not-live`);
  }

  const now = new Date();

  // One running timer per user: starting a new one closes the old one.
  await closeRunningEntries(supabase, context.workspace.id, context.userId, now);

  const { error } = await supabase.from("time_entries").insert({
    workspace_id: context.workspace.id,
    task_id: taskId,
    user_id: context.userId,
    started_at: now.toISOString(),
    minutes: null,
    logged_on: todayUtc(),
    billable: true,
  });

  if (error) {
    redirect(`${TIME_PATH}?error=timer-failed`);
  }

  revalidatePath(TIME_PATH);
  revalidatePath(taskPath(task.project_id, taskId));
  redirect(`${TIME_PATH}?notice=timer-started`);
}

export async function stopTimer(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const entryId = text(formData, "entry_id");
  if (!entryId) {
    redirect(TIME_PATH);
  }

  const { data } = await supabase
    .from("time_entries")
    .select("id, task_id, user_id, minutes, started_at, tasks(project_id)")
    .eq("workspace_id", context.workspace.id)
    .eq("id", entryId)
    .maybeSingle();

  const entry = data as {
    id: string;
    task_id: string;
    user_id: string;
    minutes: number | null;
    started_at: string | null;
    tasks: { project_id: string } | null;
  } | null;

  if (!entry) {
    redirect(`${TIME_PATH}?error=entry-not-found`);
  }

  // A timer belongs to its owner — nobody else can stop it.
  if (entry.user_id !== context.userId) {
    redirect(`${TIME_PATH}?error=not-allowed`);
  }

  if (entry.minutes == null) {
    const now = new Date();
    const started = entry.started_at ? new Date(entry.started_at) : now;
    const minutes = Math.max(
      1,
      Math.round((now.getTime() - started.getTime()) / 60000),
    );
    await supabase
      .from("time_entries")
      .update({ ended_at: now.toISOString(), minutes })
      .eq("workspace_id", context.workspace.id)
      .eq("id", entry.id);
  }

  revalidatePath(TIME_PATH);
  if (entry.tasks?.project_id) {
    revalidatePath(taskPath(entry.tasks.project_id, entry.task_id));
  }
  redirect(`${TIME_PATH}?notice=timer-stopped`);
}

export async function addManualEntry(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = text(formData, "task_id");
  if (!taskId) {
    redirect(`${TIME_PATH}?error=invalid-task`);
  }

  const minutes = intOrNull(formData, "minutes");
  if (!minutes || minutes <= 0) {
    redirect(`${TIME_PATH}?error=invalid-minutes`);
  }

  const loggedOnRaw = text(formData, "logged_on");
  if (loggedOnRaw && !isDateString(loggedOnRaw)) {
    redirect(`${TIME_PATH}?error=invalid-date`);
  }
  const loggedOn = loggedOnRaw ?? todayUtc();

  const { data: task } = await supabase
    .from("tasks")
    .select("id, project_id")
    .eq("workspace_id", context.workspace.id)
    .eq("id", taskId)
    .maybeSingle();

  if (!task) {
    redirect(`${TIME_PATH}?error=invalid-task`);
  }

  const billable = formData.get("billable") != null;
  const payload = {
    workspace_id: context.workspace.id,
    task_id: taskId,
    user_id: context.userId,
    minutes,
    note: text(formData, "note"),
    logged_on: loggedOn,
  };

  // billable arrives with the Projects depth migration; retry without it
  // so manual logging keeps working on a pre-migration database.
  let { error } = await supabase
    .from("time_entries")
    .insert({ ...payload, billable });
  if (error) {
    ({ error } = await supabase.from("time_entries").insert(payload));
  }
  if (error) {
    redirect(`${TIME_PATH}?error=entry-failed`);
  }

  revalidatePath(TIME_PATH);
  revalidatePath(taskPath(task.project_id, taskId));
  redirect(`${TIME_PATH}?week=${mondayOf(loggedOn)}&notice=entry-added`);
}

export async function deleteTimeEntry(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const entryId = text(formData, "entry_id");
  const weekRaw = text(formData, "week");
  const week = isDateString(weekRaw) ? weekRaw : null;
  const backTo = (extra: string) =>
    `${TIME_PATH}?${week ? `week=${week}&` : ""}${extra}`;

  if (!entryId) {
    redirect(TIME_PATH);
  }

  const { data } = await supabase
    .from("time_entries")
    .select("id, task_id, user_id, tasks(project_id)")
    .eq("workspace_id", context.workspace.id)
    .eq("id", entryId)
    .maybeSingle();

  const entry = data as {
    id: string;
    task_id: string;
    user_id: string;
    tasks: { project_id: string } | null;
  } | null;

  if (!entry) {
    redirect(backTo("error=entry-not-found"));
  }

  // Own entries, or any entry for owners/admins/managers.
  const allowed =
    entry.user_id === context.userId ||
    PRIVILEGED_ROLES.includes(context.role);
  if (!allowed) {
    redirect(backTo("error=not-allowed"));
  }

  await supabase
    .from("time_entries")
    .delete()
    .eq("workspace_id", context.workspace.id)
    .eq("id", entry.id);

  revalidatePath(TIME_PATH);
  if (entry.tasks?.project_id) {
    revalidatePath(taskPath(entry.tasks.project_id, entry.task_id));
  }
  redirect(backTo("notice=entry-deleted"));
}
