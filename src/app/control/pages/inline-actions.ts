"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

/**
 * Inline (no-navigation) actions for the Websites section lists.
 * Unlike the form actions in ./actions these never redirect: the
 * client flips its state optimistically and rolls back when
 * { ok: false } comes back. Every action re-verifies the row
 * belongs to the caller's active workspace before touching it.
 */
export type InlineResult = { ok: true } | { ok: false; error: string };

const SAVE_ERROR = "Could not save. Your change was undone.";

export async function toggleSitePublished(
  id: string,
  published: boolean
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { error } = await supabase
    .from("sites")
    .update({ is_published: published })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/pages");
  revalidatePath("/control/websites");
  return { ok: true };
}

export async function togglePagePublished(
  id: string,
  published: boolean
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { error } = await supabase
    .from("site_pages")
    .update({ is_published: published })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/pages");
  revalidatePath("/control/websites");
  revalidatePath(`/control/pages/${id}`);
  return { ok: true };
}

export async function deletePageInline(id: string): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { error } = await supabase
    .from("site_pages")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/pages");
  revalidatePath("/control/websites");
  return { ok: true };
}
