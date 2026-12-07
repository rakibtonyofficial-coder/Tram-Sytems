"use server";

import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

/**
 * Inline (no-navigation) time-entry actions for the timesheet grid.
 * Unlike the form actions in ./actions they never redirect: the
 * client updates optimistically and reverts when { ok: false }
 * comes back. Ownership mirrors deleteTimeEntry in ./actions
 * exactly: an entry may be managed by its owner, or by any member
 * whose workspace role is owner / admin / manager
 * (PRIVILEGED_ROLES). Every lookup is workspace-guarded through
 * the entry's workspace_id (the active workspace from context).
 */

const PRIVILEGED_ROLES = ["owner", "admin", "manager"];

export type TimeInlineResult = { ok: true } | { ok: false; error: string };

export type TimeEntryPatch = {
  minutes?: number;
  logged_on?: string;
  note?: string | null;
  billable?: boolean;
};

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type EntryGuardRow = {
  id: string;
  user_id: string;
  minutes: number | null;
};

async function loadManageableEntry(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  role: string,
  entryId: string,
): Promise<
  | { ok: true; entry: EntryGuardRow }
  | { ok: false; error: string }
> {
  const { data } = await supabase
    .from("time_entries")
    .select("id, user_id, minutes")
    .eq("workspace_id", workspaceId)
    .eq("id", entryId)
    .maybeSingle();

  const entry = data as EntryGuardRow | null;
  if (!entry) {
    return { ok: false, error: "That entry no longer exists." };
  }

  // Own entries, or any entry for owners/admins/managers — the
  // exact rule deleteTimeEntry enforces.
  const allowed =
    entry.user_id === userId || PRIVILEGED_ROLES.includes(role);
  if (!allowed) {
    return { ok: false, error: "You can only manage your own time entries." };
  }
  return { ok: true, entry };
}

function isDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function updateTimeEntryInline(
  entryId: string,
  patch: TimeEntryPatch,
): Promise<TimeInlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const guard = await loadManageableEntry(
    supabase,
    workspaceId,
    context.userId,
    context.role,
    entryId,
  );
  if (!guard.ok) return guard;

  const running = guard.entry.minutes == null;

  const update: Record<string, unknown> = {};
  if (patch.minutes !== undefined) {
    if (running) {
      return {
        ok: false,
        error: "Stop the timer before editing its duration.",
      };
    }
    if (
      !Number.isFinite(patch.minutes) ||
      Math.round(patch.minutes) < 1 ||
      patch.minutes > 100000
    ) {
      return { ok: false, error: "Enter a duration of at least 1 minute." };
    }
    update.minutes = Math.round(patch.minutes);
  }
  if (patch.logged_on !== undefined) {
    if (running) {
      return {
        ok: false,
        error: "Stop the timer before changing its date.",
      };
    }
    if (!isDateString(patch.logged_on)) {
      return { ok: false, error: "Enter a valid date for the entry." };
    }
    update.logged_on = patch.logged_on;
  }
  if (patch.note !== undefined) {
    update.note = patch.note?.trim() ? patch.note.trim() : null;
  }
  if (patch.billable !== undefined) {
    update.billable = patch.billable;
  }
  if (Object.keys(update).length === 0) return { ok: true };

  let { error } = await supabase
    .from("time_entries")
    .update(update)
    .eq("workspace_id", workspaceId)
    .eq("id", entryId);
  if (error && "billable" in update) {
    // billable arrives with the Projects depth migration; retry
    // without it so editing keeps working pre-migration (same
    // fallback addManualEntry uses).
    const rest = { ...update };
    delete rest.billable;
    if (Object.keys(rest).length === 0) return { ok: true };
    ({ error } = await supabase
      .from("time_entries")
      .update(rest)
      .eq("workspace_id", workspaceId)
      .eq("id", entryId));
  }
  if (error) {
    return { ok: false, error: "Could not save. Your change was undone." };
  }
  return { ok: true };
}

export async function deleteTimeEntryInline(
  entryId: string,
): Promise<TimeInlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const guard = await loadManageableEntry(
    supabase,
    workspaceId,
    context.userId,
    context.role,
    entryId,
  );
  if (!guard.ok) return guard;

  const { error } = await supabase
    .from("time_entries")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("id", entryId);
  if (error) {
    return { ok: false, error: "Could not delete. Please try again." };
  }
  return { ok: true };
}
