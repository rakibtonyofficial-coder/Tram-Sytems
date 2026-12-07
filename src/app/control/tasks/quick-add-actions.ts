"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Quick-add from My Work. The project page's createTask redirects back
 * to the project, so this variant performs the same insert (same
 * fields/defaults, assigned to the creator so it lands in "Assigned to
 * me") and returns to /control/tasks instead. The original action is
 * untouched.
 */
export async function quickAddTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  const title = text(formData, "title");
  if (!projectId || !title) {
    redirect("/control/tasks");
  }

  const { data, error } = await supabase
    .from("tasks")
    .insert({
      workspace_id: context.workspace.id,
      project_id: projectId,
      parent_id: null,
      title,
      description: null,
      status: "todo",
      priority: "medium",
      assigned_to: context.userId,
      start_date: null,
      due_date: text(formData, "due_date"),
      estimate_minutes: null,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect("/control/tasks");
  }

  // Automation: a new task was created (same event createTask emits).
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "task_created",
    entityType: "task",
    entityId: data.id as string,
  });

  revalidatePath("/control/tasks");
  revalidatePath("/control/projects");
  redirect("/control/tasks");
}
