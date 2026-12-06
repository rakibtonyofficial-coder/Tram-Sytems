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

export async function createProject(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/projects?error=missing-name");
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: text(formData, "description"),
      company_id: text(formData, "company_id"),
      status: text(formData, "status") ?? "planning",
      start_date: text(formData, "start_date"),
      due_date: text(formData, "due_date"),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect("/control/projects?error=create-failed");
  }

  // Automation: a new project was created.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "project_created",
    entityType: "project",
    entityId: data.id,
  });

  revalidatePath("/control/projects");
  redirect(`/control/projects/${data.id}`);
}
