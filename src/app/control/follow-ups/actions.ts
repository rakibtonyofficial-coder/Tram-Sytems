"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const FOLLOW_UP_TYPES = ["follow_up", "call", "meeting", "email", "task"] as const;

function parseDueAt(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export async function markFollowUpDone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/follow-ups");
  }

  const { error } = await supabase
    .from("activities")
    .update({ completed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect("/control/follow-ups?error=update-failed");
  }

  revalidatePath("/control/follow-ups");
  redirect("/control/follow-ups");
}

export async function snoozeFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/follow-ups");
  }

  const { data: row } = await supabase
    .from("activities")
    .select("due_at")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!row?.due_at) {
    redirect("/control/follow-ups?error=update-failed");
  }

  const nextDue = new Date(
    new Date(row.due_at as string).getTime() + 24 * 60 * 60 * 1000
  ).toISOString();

  const { error } = await supabase
    .from("activities")
    .update({ due_at: nextDue })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect("/control/follow-ups?error=update-failed");
  }

  revalidatePath("/control/follow-ups");
  redirect("/control/follow-ups");
}

export async function deleteFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/follow-ups");
  }

  const { error } = await supabase
    .from("activities")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect("/control/follow-ups?error=delete-failed");
  }

  revalidatePath("/control/follow-ups");
  redirect("/control/follow-ups");
}

export async function createFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const title = text(formData, "title");
  const dueAt = parseDueAt(text(formData, "due_at"));
  if (!contactId || !title || !dueAt) {
    redirect("/control/follow-ups?error=missing-fields");
  }

  const rawType = text(formData, "activity_type");
  const activityType = (FOLLOW_UP_TYPES as readonly string[]).includes(
    rawType ?? ""
  )
    ? rawType
    : "follow_up";

  const { error } = await supabase.from("activities").insert({
    workspace_id: context.workspace.id,
    contact_id: contactId,
    deal_id: text(formData, "deal_id"),
    activity_type: activityType,
    title,
    due_at: dueAt,
    assigned_to: context.userId,
  });

  if (error) {
    redirect("/control/follow-ups?error=create-failed");
  }

  revalidatePath("/control/follow-ups");
  redirect("/control/follow-ups");
}
