"use server";

import { revalidatePath } from "next/cache";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { PAGE_TEMPLATES, templateSections } from "@/lib/control/page-templates";
import { createClient } from "@/lib/supabase/server";
import { slugifySlug } from "@/types/control/pages";

/**
 * Inline (no-navigation) actions for the Websites section lists.
 * Unlike the form actions in ./actions these never redirect: the
 * client flips its state optimistically and rolls back when
 * { ok: false } comes back. Existing-row changes use the caller's
 * authenticated Supabase session and rely on row-level security.
 */
export type InlineResult = { ok: true } | { ok: false; error: string };

const SAVE_ERROR = "Could not save. Your change was undone.";

export async function toggleSitePublished(
  id: string,
  published: boolean
): Promise<InlineResult> {
  const supabase = await createClient();

  // The signed-in Supabase client enforces workspace access through RLS.
  // Filtering by the row ID is sufficient and avoids extra auth/membership
  // reads before this single-row update.
  const { error } = await supabase
    .from("sites")
    .update({ is_published: published })
    .eq("id", id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/websites");
  return { ok: true };
}

export async function togglePagePublished(
  id: string,
  published: boolean
): Promise<InlineResult> {
  const supabase = await createClient();

  const { error } = await supabase
    .from("site_pages")
    .update({ is_published: published })
    .eq("id", id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/websites");
  return { ok: true };
}

export type CreateFromTemplateResult =
  | { ok: true; pageId: string }
  | { ok: false; error: string };

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

/**
 * One-click template use, inline edition. The old path was a form
 * action: the browser posted the form, the server created the page
 * and answered with a redirect, and the browser then loaded the
 * builder as a fresh document — two full server round trips plus a
 * discarded re-render of the gallery. This action does the same
 * work (workspace check + insert) in ONE round trip and returns the
 * new page id, so the client can router.push straight to the
 * builder, whose loading skeleton paints immediately.
 *
 * Slug semantics are unchanged from the form action: the title
 * comes from the template and the slug is made unique by suffixing
 * (-2, -3, …) — the common path is exactly ONE insert; the retry
 * loop only spins on a genuine slug clash.
 */
export async function createPageFromTemplateInline(
  siteId: string,
  templateId: string
): Promise<CreateFromTemplateResult> {
  const template = PAGE_TEMPLATES.find((entry) => entry.id === templateId);
  if (!siteId || !template) {
    return { ok: false, error: "Choose a site and a template first." };
  }

  // Creation needs the verified workspace ID. Existing-row actions above
  // can rely on the session's RLS policies and stay to one database call.
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const baseSlug = slugifySlug(template.name);
  const sections = templateSections(template.id);

  let createdId: string | null = null;
  let lastError: { code?: string } | null = null;
  for (let attempt = 0; attempt < 25 && !createdId; attempt += 1) {
    const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
    const { data, error } = await supabase
      .from("site_pages")
      .insert({
        workspace_id: context.workspace.id,
        site_id: siteId,
        title: template.name,
        slug,
        sections,
      })
      .select("id")
      .single();

    if (!error && data) {
      createdId = data.id as string;
    } else {
      lastError = error;
      if (!isUniqueViolation(error)) break;
    }
  }

  if (!createdId) {
    return {
      ok: false,
      error: isUniqueViolation(lastError)
        ? "Too many pages already use this template's name — rename one and try again."
        : "Could not create the page. Please try again.",
    };
  }

  revalidatePath("/control/pages");
  revalidatePath("/control/websites");
  return { ok: true, pageId: createdId };
}

export type FormsResult =
  | { ok: true; forms: { id: string; name: string }[] }
  | { ok: false; error: string };

/**
 * The builder's form options, loaded on demand: the list is only
 * needed when a form block's settings are opened (or one is just
 * added), so it no longer rides along with the builder's first
 * server load. The client fetches it once, the first time a form
 * block is selected.
 */
export async function getFormsInline(): Promise<FormsResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("forms")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return { ok: false, error: "Could not load your forms." };
  }
  return { ok: true, forms: (data ?? []) as { id: string; name: string }[] };
}

export async function deletePageInline(id: string): Promise<InlineResult> {
  const supabase = await createClient();

  const { error } = await supabase
    .from("site_pages")
    .delete()
    .eq("id", id);

  if (error) return { ok: false, error: SAVE_ERROR };

  revalidatePath("/control/websites");
  return { ok: true };
}
