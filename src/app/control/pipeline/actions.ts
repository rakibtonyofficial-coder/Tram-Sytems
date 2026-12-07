"use server";

import { revalidatePath } from "next/cache";
import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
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

  // Load the deal first so a transition into Won/Lost can be detected
  // (and notified) after the move succeeds.
  const { data: deal } = await supabase
    .from("deals")
    .select("title, status, stage_id, assigned_to, created_by")
    .eq("workspace_id", workspaceId)
    .eq("id", dealId)
    .maybeSingle();

  const newStatus = statusForStageName(stage.name);

  await supabase
    .from("deals")
    .update({
      stage_id: stage.id,
      pipeline_id: stage.pipeline_id,
      status: newStatus,
    })
    .eq("workspace_id", workspaceId)
    .eq("id", dealId);

  // Automation: a real stage change (a drop back into the same column
  // is not one), plus won/lost when the move enters that state.
  if (deal && deal.stage_id !== stage.id) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "deal_stage_changed",
      entityType: "deal",
      entityId: dealId,
    });
  }

  if (
    deal &&
    (newStatus === "won" || newStatus === "lost") &&
    deal.status !== newStatus
  ) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: newStatus === "won" ? "deal_won" : "deal_lost",
      entityType: "deal",
      entityId: dealId,
    });

    await notify(supabase, {
      workspaceId,
      userIds: [deal.assigned_to, deal.created_by].filter(
        (userId) => userId !== context.userId,
      ),
      type: newStatus === "won" ? "deal_won" : "deal_lost",
      title: `Deal ${newStatus}: ${deal.title}`,
      link: `/control/pipeline/${dealId}`,
    });
  }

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

  const { data: created } = await supabase
    .from("deals")
    .insert({
      workspace_id: workspaceId,
      pipeline_id: stage.pipeline_id,
      stage_id: stage.id,
      title,
      value,
      currency: "EUR",
      contact_id: contactId || null,
      status: statusForStageName(stage.name),
    })
    .select("id")
    .single();

  if (created) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "deal_created",
      entityType: "deal",
      entityId: created.id,
    });
  }

  revalidatePath("/control/pipeline");
}
