"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Both actions are scoped to the current user twice over: the update
// filters on user_id = context.userId in the query itself, and the
// notifications RLS policies only ever let a recipient touch their
// own rows.

export async function markNotificationRead(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = formData.get("id");
  if (typeof id !== "string" || !id) {
    return;
  }

  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("user_id", context.userId);

  revalidatePath("/control/notifications");
}

export async function markAllNotificationsRead() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", context.userId)
    .eq("is_read", false);

  revalidatePath("/control/notifications");
}
