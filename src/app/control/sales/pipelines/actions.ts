"use server";

import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Pipeline manager actions (spec Page 3.2). Pipelines are archived,
// never hard-deleted. Two columns arrive with the Sales migration
// (20261207002000_sales.sql) — pipelines.archived_at and
// pipeline_stages.color — so actions that touch them degrade
// honestly until the migration is live: archive/restore redirect
// with a "not-live" error, and stage writes retry without colour.

const LIST_PATH = "/control/sales/pipelines";

function detailPath(pipelineId: string): string {
  return `${LIST_PATH}/${pipelineId}`;
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

// The six stages every new pipeline starts with — identical names,
// order and probabilities to the ones the CRM foundation migration
// seeds for the default pipeline, so a fresh pipeline behaves
// exactly like the original one (including Won/Lost status sync on
// the board, which keys off the stage names).
const DEFAULT_STAGES: { name: string; probability: number; color: string }[] = [
  { name: "New Lead", probability: 10, color: "purple" },
  { name: "Qualified", probability: 25, color: "purple" },
  { name: "Proposal", probability: 50, color: "purple" },
  { name: "Negotiation", probability: 75, color: "amber" },
  { name: "Won", probability: 100, color: "green" },
  { name: "Lost", probability: 0, color: "red" },
];

const STAGE_COLORS = ["purple", "green", "amber", "red", "neutral"] as const;

function parseColor(raw: string): string {
  return (STAGE_COLORS as readonly string[]).includes(raw) ? raw : "purple";
}

function parseProbability(raw: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

async function findPipeline(
  supabase: SupabaseClient,
  workspaceId: string,
  pipelineId: string,
): Promise<{ id: string; name: string } | null> {
  const { data } = await supabase
    .from("pipelines")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .eq("id", pipelineId)
    .maybeSingle();

  return (data as { id: string; name: string } | null) ?? null;
}

// ---------------------------------------------------------------
// Pipelines
// ---------------------------------------------------------------

export async function createPipeline(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  if (!name) {
    redirect(`${LIST_PATH}?error=missing-name`);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: existing } = await supabase
    .from("pipelines")
    .select("id")
    .eq("workspace_id", workspaceId)
    .ilike("name", name)
    .maybeSingle();

  if (existing) {
    redirect(`${LIST_PATH}?error=duplicate-name`);
  }

  const { data: last } = await supabase
    .from("pipelines")
    .select("position")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = ((last as { position: number } | null)?.position ?? -1) + 1;

  const { data: created, error } = await supabase
    .from("pipelines")
    .insert({
      workspace_id: workspaceId,
      name,
      description: description || null,
      position,
    })
    .select("id")
    .single();

  if (error || !created) {
    redirect(`${LIST_PATH}?error=create-failed`);
  }

  const pipelineId = (created as { id: string }).id;

  // Seed the default stages so the pipeline is usable immediately.
  // Try with colour first; before the Sales migration runs the
  // colour column does not exist, so fall back to the base columns.
  const baseStages = DEFAULT_STAGES.map((stage, index) => ({
    workspace_id: workspaceId,
    pipeline_id: pipelineId,
    name: stage.name,
    position: index,
    probability: stage.probability,
  }));
  const withColor = baseStages.map((stage, index) => ({
    ...stage,
    color: DEFAULT_STAGES[index].color,
  }));
  const { error: colorError } = await supabase
    .from("pipeline_stages")
    .insert(withColor);

  if (colorError) {
    await supabase.from("pipeline_stages").insert(baseStages);
  }

  redirect(detailPath(pipelineId));
}

export async function updatePipeline(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  if (!pipelineId) {
    redirect(LIST_PATH);
  }

  if (!name) {
    redirect(`${detailPath(pipelineId)}?error=missing-name`);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const pipeline = await findPipeline(supabase, workspaceId, pipelineId);
  if (!pipeline) {
    redirect(`${LIST_PATH}?error=pipeline-not-found`);
  }

  const { data: clash } = await supabase
    .from("pipelines")
    .select("id")
    .eq("workspace_id", workspaceId)
    .ilike("name", name)
    .neq("id", pipelineId)
    .maybeSingle();

  if (clash) {
    redirect(`${detailPath(pipelineId)}?error=duplicate-name`);
  }

  const { error } = await supabase
    .from("pipelines")
    .update({ name, description: description || null })
    .eq("workspace_id", workspaceId)
    .eq("id", pipelineId);

  if (error) {
    redirect(`${detailPath(pipelineId)}?error=update-failed`);
  }

  redirect(detailPath(pipelineId));
}

export async function setDefaultPipeline(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const back = String(formData.get("back") ?? "").trim();

  if (!pipelineId) {
    redirect(LIST_PATH);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const pipeline = await findPipeline(supabase, workspaceId, pipelineId);
  if (!pipeline) {
    redirect(`${LIST_PATH}?error=pipeline-not-found`);
  }

  const { error: clearError } = await supabase
    .from("pipelines")
    .update({ is_default: false })
    .eq("workspace_id", workspaceId)
    .eq("is_default", true);

  if (clearError) {
    redirect(`${LIST_PATH}?error=update-failed`);
  }

  const { error } = await supabase
    .from("pipelines")
    .update({ is_default: true })
    .eq("workspace_id", workspaceId)
    .eq("id", pipelineId);

  if (error) {
    redirect(`${LIST_PATH}?error=update-failed`);
  }

  redirect(back === "detail" ? detailPath(pipelineId) : LIST_PATH);
}

export async function archivePipeline(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();

  if (!pipelineId) {
    redirect(LIST_PATH);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { error } = await supabase
    .from("pipelines")
    .update({ archived_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("id", pipelineId);

  // Before the Sales migration runs this update fails because the
  // archived_at column does not exist yet — say so honestly.
  if (error) {
    redirect(`${LIST_PATH}?error=not-live`);
  }

  redirect(LIST_PATH);
}

export async function restorePipeline(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();

  if (!pipelineId) {
    redirect(LIST_PATH);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { error } = await supabase
    .from("pipelines")
    .update({ archived_at: null })
    .eq("workspace_id", workspaceId)
    .eq("id", pipelineId);

  if (error) {
    redirect(`${LIST_PATH}?error=not-live`);
  }

  redirect(LIST_PATH);
}

// ---------------------------------------------------------------
// Stages
// ---------------------------------------------------------------

export async function addStage(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const probability = parseProbability(String(formData.get("probability") ?? ""));
  const color = parseColor(String(formData.get("color") ?? ""));

  if (!pipelineId) {
    redirect(LIST_PATH);
  }

  if (!name) {
    redirect(`${detailPath(pipelineId)}?error=missing-stage-name`);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const pipeline = await findPipeline(supabase, workspaceId, pipelineId);
  if (!pipeline) {
    redirect(`${LIST_PATH}?error=pipeline-not-found`);
  }

  const { data: clash } = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .ilike("name", name)
    .maybeSingle();

  if (clash) {
    redirect(`${detailPath(pipelineId)}?error=duplicate-stage`);
  }

  const { data: last } = await supabase
    .from("pipeline_stages")
    .select("position")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = ((last as { position: number } | null)?.position ?? -1) + 1;

  const base = {
    workspace_id: workspaceId,
    pipeline_id: pipelineId,
    name,
    position,
    probability,
  };

  const { error } = await supabase
    .from("pipeline_stages")
    .insert({ ...base, color });

  if (error) {
    // Colour column not live yet — retry with the base columns.
    const { error: retryError } = await supabase
      .from("pipeline_stages")
      .insert(base);
    if (retryError) {
      redirect(`${detailPath(pipelineId)}?error=create-failed`);
    }
  }

  redirect(detailPath(pipelineId));
}

export async function updateStage(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const stageId = String(formData.get("stage_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const probability = parseProbability(String(formData.get("probability") ?? ""));
  const color = parseColor(String(formData.get("color") ?? ""));

  if (!pipelineId || !stageId) {
    redirect(LIST_PATH);
  }

  if (!name) {
    redirect(`${detailPath(pipelineId)}?error=missing-stage-name`);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: clash } = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .ilike("name", name)
    .neq("id", stageId)
    .maybeSingle();

  if (clash) {
    redirect(`${detailPath(pipelineId)}?error=duplicate-stage`);
  }

  const { error } = await supabase
    .from("pipeline_stages")
    .update({ name, probability, color })
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .eq("id", stageId);

  if (error) {
    const { error: retryError } = await supabase
      .from("pipeline_stages")
      .update({ name, probability })
      .eq("workspace_id", workspaceId)
      .eq("pipeline_id", pipelineId)
      .eq("id", stageId);
    if (retryError) {
      redirect(`${detailPath(pipelineId)}?error=update-failed`);
    }
  }

  redirect(detailPath(pipelineId));
}

export async function moveStage(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const stageId = String(formData.get("stage_id") ?? "").trim();
  const direction = String(formData.get("direction") ?? "").trim();

  if (!pipelineId || !stageId || (direction !== "up" && direction !== "down")) {
    redirect(LIST_PATH);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: stageData } = await supabase
    .from("pipeline_stages")
    .select("id, position")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const stages = (stageData ?? []) as { id: string; position: number }[];
  const index = stages.findIndex((stage) => stage.id === stageId);
  const swapIndex = direction === "up" ? index - 1 : index + 1;

  if (index < 0 || swapIndex < 0 || swapIndex >= stages.length) {
    redirect(detailPath(pipelineId));
  }

  const current = stages[index];
  const neighbour = stages[swapIndex];

  // Positions carry no unique constraint, so the swap is two plain
  // updates: neighbour takes the current position, then the stage
  // takes the neighbour's old position.
  await supabase
    .from("pipeline_stages")
    .update({ position: current.position })
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .eq("id", neighbour.id);

  await supabase
    .from("pipeline_stages")
    .update({ position: neighbour.position })
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .eq("id", current.id);

  redirect(detailPath(pipelineId));
}

export async function deleteStage(formData: FormData) {
  const pipelineId = String(formData.get("pipeline_id") ?? "").trim();
  const stageId = String(formData.get("stage_id") ?? "").trim();

  if (!pipelineId || !stageId) {
    redirect(LIST_PATH);
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Safeguard 1: a stage holding deals can never be deleted — the
  // deals would lose their place on the board.
  const { count: dealCount } = await supabase
    .from("deals")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .eq("stage_id", stageId);

  if ((dealCount ?? 0) > 0) {
    redirect(`${detailPath(pipelineId)}?error=stage-has-deals`);
  }

  // Safeguard 2: a pipeline must keep at least one stage.
  const { count: stageCount } = await supabase
    .from("pipeline_stages")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId);

  if ((stageCount ?? 0) <= 1) {
    redirect(`${detailPath(pipelineId)}?error=last-stage`);
  }

  const { error } = await supabase
    .from("pipeline_stages")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipelineId)
    .eq("id", stageId);

  if (error) {
    redirect(`${detailPath(pipelineId)}?error=update-failed`);
  }

  redirect(detailPath(pipelineId));
}
