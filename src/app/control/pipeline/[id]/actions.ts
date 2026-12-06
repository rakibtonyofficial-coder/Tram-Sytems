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

type StageLookup = {
  id: string;
  pipeline_id: string;
  name: string;
};

async function findStage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  stageId: string,
): Promise<StageLookup | null> {
  const { data } = await supabase
    .from("pipeline_stages")
    .select("id, pipeline_id, name")
    .eq("workspace_id", workspaceId)
    .eq("id", stageId)
    .maybeSingle();

  return (data as StageLookup | null) ?? null;
}

// Same rule as the pipeline board (pipeline/actions.ts): a deal's status is
// a function of its stage name — "Won" → won, "Lost" → lost, anything else
// → open. Dragging on the board and editing here stay in sync.
function statusForStageName(stageName: string): "open" | "won" | "lost" {
  const normalized = stageName.trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

export async function updateDeal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  const title = text(formData, "title");
  if (!id || !title) {
    redirect("/control/pipeline");
  }

  const stageId = text(formData, "stage_id");
  const stage = stageId
    ? await findStage(supabase, workspaceId, stageId)
    : null;
  if (!stage) {
    redirect(`/control/pipeline/${id}?error=invalid-stage`);
  }

  const rawValue = Number(formData.get("value") ?? 0);
  const value = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;

  const { error } = await supabase
    .from("deals")
    .update({
      title,
      value,
      currency: text(formData, "currency") ?? "BDT",
      stage_id: stage.id,
      pipeline_id: stage.pipeline_id,
      status: statusForStageName(stage.name),
      expected_close_date: text(formData, "expected_close_date"),
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      assigned_to: text(formData, "assigned_to"),
      description: text(formData, "description"),
    })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`/control/pipeline/${id}?error=update-failed`);
  }

  revalidatePath("/control/pipeline");
  revalidatePath(`/control/pipeline/${id}`);
  redirect(`/control/pipeline/${id}`);
}

export async function deleteDeal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/pipeline");
  }

  await supabase
    .from("deals")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath("/control/pipeline");
  redirect("/control/pipeline");
}

async function loadDealLinks(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  dealId: string,
): Promise<{ contact_id: string | null; company_id: string | null } | null> {
  const { data } = await supabase
    .from("deals")
    .select("contact_id, company_id")
    .eq("id", dealId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  return data ?? null;
}

export async function addDealNote(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const dealId = text(formData, "deal_id");
  const title = text(formData, "title");
  if (!dealId || !title) {
    redirect("/control/pipeline");
  }

  // Link the note to the deal's contact/company too, so it also appears on
  // their timelines (everything connected).
  const links = await loadDealLinks(supabase, workspaceId, dealId);

  await supabase.from("activities").insert({
    workspace_id: workspaceId,
    deal_id: dealId,
    contact_id: links?.contact_id ?? null,
    company_id: links?.company_id ?? null,
    activity_type: "note",
    title,
    description: text(formData, "description"),
  });

  revalidatePath(`/control/pipeline/${dealId}`);
  redirect(`/control/pipeline/${dealId}`);
}

export async function addDealFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const dealId = text(formData, "deal_id");
  const title = text(formData, "title");
  if (!dealId || !title) {
    redirect("/control/pipeline");
  }

  const rawDue = text(formData, "due_at");
  let dueAt: string | null = null;
  if (rawDue) {
    const parsed = new Date(rawDue);
    dueAt = Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const links = await loadDealLinks(supabase, workspaceId, dealId);

  await supabase.from("activities").insert({
    workspace_id: workspaceId,
    deal_id: dealId,
    contact_id: links?.contact_id ?? null,
    company_id: links?.company_id ?? null,
    activity_type: "follow_up",
    title,
    description: text(formData, "description"),
    due_at: dueAt,
  });

  revalidatePath(`/control/pipeline/${dealId}`);
  redirect(`/control/pipeline/${dealId}`);
}
