"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

export async function setTaskStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = formData.get("id");
  const status = formData.get("status");
  if (typeof id !== "string" || typeof status !== "string") {
    redirect("/control/tasks");
  }

  await supabase
    .from("tasks")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath("/control/tasks");
  revalidatePath("/control/projects");
  redirect("/control/tasks");
}
