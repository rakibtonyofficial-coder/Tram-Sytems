"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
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

  // Load the current deal so a transition into won/lost can be
  // detected (and notified) after the update succeeds. select("*") so
  // the sales-migration fields (priority / source / lost_reason) are
  // read defensively before that migration runs.
  const { data: previous } = await supabase
    .from("deals")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  const newStatus = statusForStageName(stage.name);
  const submittedAssignee = text(formData, "assigned_to");

  const basePayload = {
    title,
    value,
    currency: text(formData, "currency") ?? "EUR",
    stage_id: stage.id,
    pipeline_id: stage.pipeline_id,
    status: newStatus,
    expected_close_date: text(formData, "expected_close_date"),
    contact_id: text(formData, "contact_id"),
    company_id: text(formData, "company_id"),
    assigned_to: submittedAssignee,
    description: text(formData, "description"),
  };

  // Sales fields (priority / source / lost_reason). The lost reason is
  // only overwritten when the form actually rendered the field —
  // otherwise the stored reason is kept untouched.
  const submittedPriority = text(formData, "priority");
  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    priority:
      submittedPriority === "low" ||
      submittedPriority === "medium" ||
      submittedPriority === "high"
        ? submittedPriority
        : "medium",
    source: text(formData, "source"),
  };
  if (typeof formData.get("lost_reason") === "string") {
    extendedPayload.lost_reason = text(formData, "lost_reason");
  }
  if (typeof formData.get("lost_note") === "string") {
    extendedPayload.lost_note = text(formData, "lost_note");
  }

  let { error } = await supabase
    .from("deals")
    .update(extendedPayload)
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error && "lost_note" in extendedPayload) {
    // The lost_note column arrives with the Sales Complete migration;
    // until it runs, retry without just that field so the rest of the
    // edit (including the lost reason) still saves.
    delete extendedPayload.lost_note;
    ({ error } = await supabase
      .from("deals")
      .update(extendedPayload)
      .eq("id", id)
      .eq("workspace_id", workspaceId));
  }

  if (error) {
    // Sales columns not live yet — retry with the core fields only,
    // so editing a deal keeps working before the migration runs
    // (same fallback pattern as Contacts).
    ({ error } = await supabase
      .from("deals")
      .update(basePayload)
      .eq("id", id)
      .eq("workspace_id", workspaceId));
  }

  if (error) {
    redirect(`/control/pipeline/${id}?error=update-failed`);
  }

  // Automation: stage change only when the stage actually moved, and
  // won/lost only when the edit enters that state (same rule as the
  // notification below).
  if (previous && previous.stage_id !== stage.id) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "deal_stage_changed",
      entityType: "deal",
      entityId: id,
    });
  }

  if (
    previous &&
    (newStatus === "won" || newStatus === "lost") &&
    previous.status !== newStatus
  ) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: newStatus === "won" ? "deal_won" : "deal_lost",
      entityType: "deal",
      entityId: id,
    });

    await notify(supabase, {
      workspaceId,
      userIds: [
        submittedAssignee ?? previous.assigned_to,
        previous.created_by,
      ].filter((userId) => userId !== context.userId),
      type: newStatus === "won" ? "deal_won" : "deal_lost",
      title: `Deal ${newStatus}: ${title}`,
      link: `/control/pipeline/${id}`,
    });
  }

  revalidatePath("/control/pipeline");
  revalidatePath(`/control/pipeline/${id}`);
  redirect(`/control/pipeline/${id}`);
}

// Quick status actions from the deal header: Mark won / Mark lost /
// Reopen. Won/Lost move the deal into the pipeline's stage of the same
// name when one exists (the board's stage-name rule); Reopen returns
// the deal to the pipeline's first stage when it currently sits in a
// Won/Lost stage. Transitions into won/lost notify exactly like
// updateDeal does.
export async function markDealStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  const target = text(formData, "target_status");
  if (!id || (target !== "won" && target !== "lost" && target !== "open")) {
    redirect("/control/pipeline");
  }

  const { data: deal } = await supabase
    .from("deals")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!deal) {
    redirect("/control/pipeline");
  }

  const { data: stageRows } = await supabase
    .from("pipeline_stages")
    .select("id, pipeline_id, name, position")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", deal.pipeline_id)
    .order("position", { ascending: true });

  type StageWithPosition = StageLookup & { position: number };
  const stages = (stageRows ?? []) as StageWithPosition[];
  const stageByName = (name: string) =>
    stages.find(
      (stage) => stage.name.trim().toLowerCase() === name,
    );

  let stageId = deal.stage_id as string;
  if (target === "won" || target === "lost") {
    const named = stageByName(target);
    if (named) {
      stageId = named.id;
    }
  } else {
    // Reopen: leave Won/Lost stages behind for the first stage.
    const current = stages.find((stage) => stage.id === stageId);
    if (current && statusForStageName(current.name) !== "open") {
      if (stages.length > 0) {
        stageId = stages[0].id;
      }
    }
  }

  const stage = stages.find((candidate) => candidate.id === stageId);
  const update: Record<string, unknown> = {
    stage_id: stageId,
    pipeline_id: stage?.pipeline_id ?? deal.pipeline_id,
    status: target,
  };

  // Keep a submitted lost reason / note; when a field is absent or
  // blank the stored value is left untouched.
  const submittedReason =
    target === "lost" ? text(formData, "lost_reason") : null;
  if (submittedReason) {
    update.lost_reason = submittedReason;
  }
  const submittedNote =
    target === "lost" ? text(formData, "lost_note") : null;
  if (submittedNote) {
    update.lost_note = submittedNote;
  }

  let { error } = await supabase
    .from("deals")
    .update(update)
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error && "lost_note" in update) {
    // lost_note arrives with the Sales Complete migration — retry
    // without it so the status change (and the reason) still save.
    delete update.lost_note;
    ({ error } = await supabase
      .from("deals")
      .update(update)
      .eq("id", id)
      .eq("workspace_id", workspaceId));
  }

  if (error && "lost_reason" in update) {
    // Sales columns not live yet — retry without the lost reason.
    delete update.lost_reason;
    ({ error } = await supabase
      .from("deals")
      .update(update)
      .eq("id", id)
      .eq("workspace_id", workspaceId));
  }

  if (error) {
    redirect(`/control/pipeline/${id}?error=update-failed`);
  }

  // Automation: stage change only when the deal actually moved stage
  // (Mark won/lost without a matching stage keeps the current one, and
  // Reopen out of an open stage moves nothing), won/lost only when the
  // action enters that state.
  if (stageId !== (deal.stage_id as string)) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "deal_stage_changed",
      entityType: "deal",
      entityId: id,
    });
  }

  if (
    (target === "won" || target === "lost") &&
    deal.status !== target
  ) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: target === "won" ? "deal_won" : "deal_lost",
      entityType: "deal",
      entityId: id,
    });

    await notify(supabase, {
      workspaceId,
      userIds: [deal.assigned_to, deal.created_by].filter(
        (userId) => userId !== context.userId,
      ),
      type: target === "won" ? "deal_won" : "deal_lost",
      title: `Deal ${target}: ${deal.title}`,
      link: `/control/pipeline/${id}`,
    });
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
