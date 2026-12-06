import { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type NotifyInput = {
  workspaceId: string;
  userIds: Array<string | null | undefined>;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
};

// Best-effort notification writer. Called by server actions AFTER the
// business write has succeeded. It must never break the caller's flow:
// every failure (table not migrated yet, RLS, network) is swallowed and
// the business action continues exactly as before.
export async function notify(
  supabase: ServerSupabase,
  input: NotifyInput,
): Promise<void> {
  try {
    const recipients = Array.from(
      new Set(
        input.userIds.filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        ),
      ),
    );

    if (!input.workspaceId || recipients.length === 0) {
      return;
    }

    const rows = recipients.map((userId) => ({
      workspace_id: input.workspaceId,
      user_id: userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
    }));

    await supabase.from("notifications").insert(rows);
  } catch {
    // Intentionally ignored — notifications are a side channel, never
    // a reason to fail a task assignment, deal update or payment.
  }
}

// Unread badge count for the app shell. Returns 0 on any error (for
// example before the notifications migration has been run).
export async function getUnreadNotificationCount(
  supabase: ServerSupabase,
  userId: string,
): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_read", false);

    if (error) {
      return 0;
    }

    return count ?? 0;
  } catch {
    return 0;
  }
}
