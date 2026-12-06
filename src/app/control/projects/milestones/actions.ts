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

function milestonesPath(): string {
  return "/control/projects/milestones";
}

// Toggle completion: a completed milestone gets its completed_at cleared
// (reopened); an open one is stamped with the current time.
export async function toggleMilestoneComplete(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect(milestonesPath());
  }

  const { data: current } = await supabase
    .from("project_milestones")
    .select("id, completed_at, project_id")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!current) {
    redirect(`${milestonesPath()}?error=not-found`);
  }

  const { error } = await supabase
    .from("project_milestones")
    .update({
      completed_at: current.completed_at ? null : new Date().toISOString(),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${milestonesPath()}?error=update-failed`);
  }

  revalidatePath(milestonesPath());
  if (current.project_id) {
    revalidatePath(`/control/projects/${current.project_id as string}`);
  }
  redirect(milestonesPath());
}

export async function deleteMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect(milestonesPath());
  }

  const { data: current } = await supabase
    .from("project_milestones")
    .select("project_id")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  await supabase
    .from("project_milestones")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath(milestonesPath());
  if (current?.project_id) {
    revalidatePath(`/control/projects/${current.project_id as string}`);
  }
  redirect(milestonesPath());
}
