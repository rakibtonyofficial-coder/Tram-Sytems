"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAutomationSweep } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

export async function runSweep() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const result = await runAutomationSweep(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
  });

  revalidatePath("/control/automation");
  revalidatePath("/control/automation/logs");

  const params = new URLSearchParams({
    swept: "1",
    overdue: String(result.overdueChecked),
    deadlines: String(result.deadlinesChecked),
    scheduled: String(result.scheduledRun),
  });
  redirect(`/control/automation?${params.toString()}`);
}
