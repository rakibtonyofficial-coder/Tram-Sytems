"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Local copy of the My Work setTaskStatus action (route folders in this
// codebase do not import actions from each other). The tasks table's
// completed_at column is kept in sync by a database trigger, so only
// the status itself is written here. After saving we return to the
// team view with the caller's filters preserved.
export async function setTaskStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = formData.get("id");
  const status = formData.get("status");
  if (typeof id !== "string" || typeof status !== "string") {
    redirect("/control/tasks/team");
  }

  await supabase
    .from("tasks")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath("/control/tasks/team");
  revalidatePath("/control/tasks");
  revalidatePath("/control/projects");

  const params = new URLSearchParams();
  for (const key of ["member", "project", "status", "priority"] as const) {
    const value = formData.get(`filter_${key}`);
    if (typeof value === "string" && value) {
      params.set(key, value);
    }
  }
  const query = params.toString();
  redirect(query ? `/control/tasks/team?${query}` : "/control/tasks/team");
}
