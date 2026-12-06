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

export async function createContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const firstName = text(formData, "first_name");
  if (!firstName) {
    redirect("/control/crm/contacts?error=missing-name");
  }

  const { error } = await supabase.from("contacts").insert({
    workspace_id: context.workspace.id,
    first_name: firstName,
    last_name: text(formData, "last_name"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    job_title: text(formData, "job_title"),
    company_id: text(formData, "company_id"),
    lifecycle_stage: text(formData, "lifecycle_stage") ?? "lead",
    source: text(formData, "source"),
    notes: text(formData, "notes"),
  });

  if (error) {
    redirect("/control/crm/contacts?error=create-failed");
  }

  revalidatePath("/control/crm/contacts");
  redirect("/control/crm/contacts");
}

export async function updateContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/contacts?error=missing-id");
  }

  const { error } = await supabase
    .from("contacts")
    .update({
      first_name: text(formData, "first_name"),
      last_name: text(formData, "last_name"),
      email: text(formData, "email"),
      phone: text(formData, "phone"),
      job_title: text(formData, "job_title"),
      company_id: text(formData, "company_id"),
      lifecycle_stage: text(formData, "lifecycle_stage") ?? "lead",
      source: text(formData, "source"),
      notes: text(formData, "notes"),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/crm/contacts/${id}?error=update-failed`);
  }

  revalidatePath("/control/crm/contacts");
  revalidatePath(`/control/crm/contacts/${id}`);
  redirect(`/control/crm/contacts/${id}`);
}

export async function addContactNote(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const title = text(formData, "title");
  if (!contactId || !title) {
    redirect("/control/crm/contacts");
  }

  await supabase.from("activities").insert({
    workspace_id: context.workspace.id,
    contact_id: contactId,
    activity_type: "note",
    title,
    description: text(formData, "description"),
  });

  revalidatePath(`/control/crm/contacts/${contactId}`);
  redirect(`/control/crm/contacts/${contactId}`);
}

export async function addContactFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const title = text(formData, "title");
  const dueRaw = text(formData, "due_at");
  const dueParsed = dueRaw ? new Date(dueRaw) : null;
  const dueAt =
    dueParsed && !Number.isNaN(dueParsed.getTime())
      ? dueParsed.toISOString()
      : null;
  if (!contactId || !title || !dueAt) {
    redirect("/control/crm/contacts");
  }

  await supabase.from("activities").insert({
    workspace_id: context.workspace.id,
    contact_id: contactId,
    activity_type: "follow_up",
    title,
    due_at: dueAt,
    assigned_to: context.userId,
  });

  revalidatePath(`/control/crm/contacts/${contactId}`);
  revalidatePath("/control/follow-ups");
  redirect(`/control/crm/contacts/${contactId}`);
}
