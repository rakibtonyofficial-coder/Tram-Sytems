"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Moves a task to a new due date from the calendar view. Returns to
// the month the user was looking at (carried in a hidden field).
export async function rescheduleTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const taskId = formData.get("task_id");
  const dueDate = formData.get("due_date");
  const month = formData.get("month");

  const back =
    typeof month === "string" && /^\d{4}-\d{2}$/.test(month)
      ? `/control/tasks/calendar?month=${month}`
      : "/control/tasks/calendar";

  if (
    typeof taskId !== "string" ||
    typeof dueDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
  ) {
    redirect(back);
  }

  await supabase
    .from("tasks")
    .update({ due_date: dueDate })
    .eq("id", taskId)
    .eq("workspace_id", context.workspace.id);

  revalidatePath("/control/tasks/calendar");
  revalidatePath("/control/tasks");
  revalidatePath("/control/projects");
  redirect(back);
}
