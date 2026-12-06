"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { validateSegmentFilters } from "./model";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function createSegment(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/crm/segments?error=missing-name");
  }

  // New segments start with no conditions; the builder on the detail
  // page is where filters are defined.
  const { data, error } = await supabase
    .from("segments")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: text(formData, "description"),
      filters: { match: "all", conditions: [] },
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect("/control/crm/segments?error=create-failed");
  }

  revalidatePath("/control/crm/segments");
  redirect(`/control/crm/segments/${data.id}`);
}

export async function updateSegmentInfo(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/segments");
  }

  const name = text(formData, "name");
  if (!name) {
    redirect(`/control/crm/segments/${id}?error=missing-name`);
  }

  const { error } = await supabase
    .from("segments")
    .update({
      name,
      description: text(formData, "description"),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/crm/segments/${id}?error=update-failed`);
  }

  revalidatePath("/control/crm/segments");
  revalidatePath(`/control/crm/segments/${id}`);
  redirect(`/control/crm/segments/${id}`);
}

export async function saveSegmentFilters(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/segments");
  }

  const raw = text(formData, "filters");
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  // The submitted JSON must pass the field/operator whitelist before
  // anything is stored — the builder is never trusted on its own.
  const filters = validateSegmentFilters(parsed);
  if (!filters) {
    redirect(`/control/crm/segments/${id}?error=invalid-filters`);
  }

  const { error } = await supabase
    .from("segments")
    .update({ filters, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/crm/segments/${id}?error=update-failed`);
  }

  revalidatePath("/control/crm/segments");
  revalidatePath(`/control/crm/segments/${id}`);
  redirect(`/control/crm/segments/${id}`);
}

export async function deleteSegment(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/segments");
  }

  const { data, error } = await supabase
    .from("segments")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .select("id");

  if (error || !data || data.length === 0) {
    redirect("/control/crm/segments?error=delete-failed");
  }

  revalidatePath("/control/crm/segments");
  redirect("/control/crm/segments");
}
