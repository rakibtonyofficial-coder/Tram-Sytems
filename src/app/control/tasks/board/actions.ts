"use server";

import { revalidatePath } from "next/cache";
import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

const BOARD_STATUSES = ["todo", "in_progress", "review", "blocked", "done"];

// Called from the board client when a card is dropped into a column.
// Mirrors the pipeline board's moveDeal: only the status is written —
// the tasks table's completed_at column is kept in sync by a database
// trigger.
export async function moveTaskStatus(formData: FormData) {
  const taskId = formData.get("task_id");
  const status = formData.get("status");
  if (typeof taskId !== "string" || typeof status !== "string") {
    return;
  }
  if (!BOARD_STATUSES.includes(status)) {
    return;
  }

  const context = await getWorkspaceContext();
  const supabase = await createClient();

  // Automation needs the BEFORE status; read it defensively so a
  // failed read can never break the move (it only skips the event).
  let previousStatus: string | null = null;
  if (status === "done") {
    try {
      const { data: existing } = await supabase
        .from("tasks")
        .select("status")
        .eq("id", taskId)
        .eq("workspace_id", context.workspace.id)
        .maybeSingle();
      previousStatus = (existing?.status as string | undefined) ?? null;
    } catch {
      previousStatus = null;
    }
  }

  await supabase
    .from("tasks")
    .update({ status })
    .eq("id", taskId)
    .eq("workspace_id", context.workspace.id);

  // Automation: the drop took the task into Done (not already there).
  if (status === "done" && previousStatus !== null && previousStatus !== "done") {
    await emitAutomationEvent(supabase, {
      workspaceId: context.workspace.id,
      userId: context.userId,
      trigger: "task_completed",
      entityType: "task",
      entityId: taskId,
    });
  }

  revalidatePath("/control/tasks/board");
  revalidatePath("/control/tasks");
  revalidatePath("/control/projects");
}
