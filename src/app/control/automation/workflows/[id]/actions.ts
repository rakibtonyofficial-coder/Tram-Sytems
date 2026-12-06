"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { testWorkflow } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  definitionChanged,
  parseActions,
  parseConditions,
  toWorkflowRow,
  triggerEntity,
  validateWorkflowDefinition,
  workflowBuilderPath as builderPath,
  workflowListPath as listPath,
} from "../../lib";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseJsonField(formData: FormData, key: string): unknown {
  const raw = text(formData, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveWorkflow(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const { data } = await supabase
    .from("automation_workflows")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) {
    redirect(`${listPath()}?error=not-found`);
  }
  const current = toWorkflowRow(data as Record<string, unknown>);

  const name = text(formData, "name");
  if (!name) {
    redirect(`${builderPath(id)}?error=missing-name`);
  }

  const description = text(formData, "description");
  const conditions = parseConditions(parseJsonField(formData, "conditions"));
  const actions = parseActions(parseJsonField(formData, "actions"));

  // The trigger itself is fixed after creation; only scheduled
  // workflows carry editable trigger settings (the frequency).
  const triggerConfig =
    current.trigger_type === "scheduled"
      ? {
          frequency:
            text(formData, "frequency") === "weekly" ? "weekly" : "daily",
        }
      : current.trigger_config;

  const entity = triggerEntity(current.trigger_type);
  const errors = validateWorkflowDefinition({ entity, conditions, actions });
  if (errors.length > 0) {
    const params = new URLSearchParams({
      error: "validation",
      issues: errors.join("\n"),
    });
    redirect(`${builderPath(id)}?${params.toString()}`);
  }

  const next = {
    name,
    description,
    trigger_config: triggerConfig,
    conditions,
    actions,
  };

  // Versioning rule: editing the definition of a live workflow
  // bumps its version, so execution logs can be tied to the
  // exact definition that ran. Drafts and paused workflows keep
  // their version until they are live and changed again.
  const version =
    current.status === "active" && definitionChanged(current, next)
      ? current.version + 1
      : current.version;

  const { error } = await supabase
    .from("automation_workflows")
    .update({ ...next, version })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${builderPath(id)}?error=save-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(builderPath(id));
  revalidatePath("/control/automation");
  redirect(`${builderPath(id)}?saved=1&version=${version}`);
}

export async function runTest(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  const entityId = text(formData, "entity_id");
  if (!id) {
    redirect(listPath());
  }
  if (!entityId) {
    redirect(`${builderPath(id)}?error=test-no-entity`);
  }

  const result = await testWorkflow(supabase, {
    workspaceId,
    userId: context.userId,
    workflowId: id,
    entityId,
  });

  if (!result) {
    redirect(`${builderPath(id)}?error=test-failed`);
  }

  // The test's only write is its log row — find it so the
  // redirect can open it directly in the logs.
  const { data: latest } = await supabase
    .from("automation_executions")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("workflow_id", id)
    .eq("status", "test")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  revalidatePath("/control/automation/logs");
  revalidatePath(builderPath(id));

  const params = new URLSearchParams({ workflow: id, status: "test" });
  if (latest?.id) params.set("execution", latest.id as string);
  redirect(`/control/automation/logs?${params.toString()}`);
}
