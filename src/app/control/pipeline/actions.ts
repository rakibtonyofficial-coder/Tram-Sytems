"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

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

function statusForStageName(stageName: string): "open" | "won" | "lost" {
  const normalized = stageName.trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

export async function moveDeal(formData: FormData) {
  const dealId = String(formData.get("deal_id") ?? "").trim();
  const stageId = String(formData.get("stage_id") ?? "").trim();

  if (!dealId || !stageId) {
    return;
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const stage = await findStage(supabase, workspaceId, stageId);
  if (!stage) {
    return;
  }

  await supabase
    .from("deals")
    .update({
      stage_id: stage.id,
      pipeline_id: stage.pipeline_id,
      status: statusForStageName(stage.name),
    })
    .eq("workspace_id", workspaceId)
    .eq("id", dealId);

  revalidatePath("/control/pipeline");
}

export async function createDeal(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const stageId = String(formData.get("stage_id") ?? "").trim();
  const contactId = String(formData.get("contact_id") ?? "").trim();
  const rawValue = Number(formData.get("value") ?? 0);
  const value = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;

  if (!title || !stageId) {
    return;
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const stage = await findStage(supabase, workspaceId, stageId);
  if (!stage) {
    return;
  }

  await supabase.from("deals").insert({
    workspace_id: workspaceId,
    pipeline_id: stage.pipeline_id,
    stage_id: stage.id,
    title,
    value,
    contact_id: contactId || null,
    status: statusForStageName(stage.name),
  });

  revalidatePath("/control/pipeline");
}
