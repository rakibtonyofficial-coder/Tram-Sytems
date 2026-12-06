"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { TRIGGER_MAP } from "@/lib/control/automation-catalog";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  toWorkflowRow,
  workflowBuilderPath as builderPath,
  workflowListPath as listPath,
} from "../lib";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function loadWorkflow(
  supabase: SupabaseServerClient,
  workspaceId: string,
  id: string,
) {
  const { data } = await supabase
    .from("automation_workflows")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  return toWorkflowRow(data as Record<string, unknown>);
}

export async function createWorkflow(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect(`${listPath()}?error=missing-name`);
  }

  const triggerType = text(formData, "trigger_type") ?? "contact_created";
  if (!TRIGGER_MAP[triggerType]) {
    redirect(`${listPath()}?error=bad-trigger`);
  }

  const { data, error } = await supabase
    .from("automation_workflows")
    .insert({
      workspace_id: context.workspace.id,
      name,
      trigger_type: triggerType,
      trigger_config:
        triggerType === "scheduled" ? { frequency: "daily" } : {},
      conditions: [],
      actions: [],
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=create-failed`);
  }

  revalidatePath(listPath());
  revalidatePath("/control/automation");
  redirect(builderPath(data.id as string));
}

/** Activate / pause from either the list or the builder. The
 *  `from` field decides where the user lands afterwards. */
export async function setWorkflowStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  const status = text(formData, "status");
  const from = text(formData, "from");
  if (!id || (status !== "active" && status !== "paused" && status !== "draft")) {
    redirect(listPath());
  }

  const back = from === "builder" ? builderPath(id) : listPath();
  const workflow = await loadWorkflow(supabase, workspaceId, id);
  if (!workflow) {
    redirect(`${listPath()}?error=not-found`);
  }

  const { error } = await supabase
    .from("automation_workflows")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${back}?error=status-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(builderPath(id));
  revalidatePath("/control/automation");
  redirect(back);
}

export async function duplicateWorkflow(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const workflow = await loadWorkflow(supabase, workspaceId, id);
  if (!workflow) {
    redirect(`${listPath()}?error=not-found`);
  }

  const { data, error } = await supabase
    .from("automation_workflows")
    .insert({
      workspace_id: workspaceId,
      name: `${workflow.name} copy`,
      description: workflow.description,
      trigger_type: workflow.trigger_type,
      trigger_config: workflow.trigger_config,
      conditions: workflow.conditions,
      actions: workflow.actions,
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=duplicate-failed`);
  }

  revalidatePath(listPath());
  revalidatePath("/control/automation");
  redirect(builderPath(data.id as string));
}

export async function deleteWorkflow(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const { error } = await supabase
    .from("automation_workflows")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${listPath()}?error=delete-failed`);
  }

  revalidatePath(listPath());
  revalidatePath("/control/automation");
  redirect(listPath());
}
