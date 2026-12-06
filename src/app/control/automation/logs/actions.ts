"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { retryExecution } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function retryFailedExecution(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const executionId = text(formData, "execution_id");
  if (!executionId) {
    redirect("/control/automation/logs");
  }

  const result = await retryExecution(supabase, {
    workspaceId,
    userId: context.userId,
    executionId,
  });

  revalidatePath("/control/automation/logs");
  revalidatePath("/control/automation");

  const params = new URLSearchParams({
    retried: String(result.retried),
    succeeded: String(result.succeeded),
  });

  // The retry writes a fresh execution row — open it so the
  // user sees exactly what the retry did.
  const { data: original } = await supabase
    .from("automation_executions")
    .select("workflow_id")
    .eq("workspace_id", workspaceId)
    .eq("id", executionId)
    .maybeSingle();

  if (original?.workflow_id) {
    const { data: latest } = await supabase
      .from("automation_executions")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("workflow_id", original.workflow_id as string)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest?.id) params.set("execution", latest.id as string);
  }

  redirect(`/control/automation/logs?${params.toString()}`);
}
