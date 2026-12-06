"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { TAG_COLORS, type TagColor } from "../types";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function detailPath(contactId: string) {
  return `/control/crm/contacts/${contactId}`;
}

async function verifyContact(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
  contactId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("contacts")
    .select("id")
    .eq("id", contactId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

// ------------------------------------------------------------------
// Tags
// ------------------------------------------------------------------

export async function attachTag(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const tagId = text(formData, "tag_id");
  if (!contactId) redirect("/control/crm/contacts");
  if (!tagId) redirect(detailPath(contactId));

  // Both the contact and the tag must live in this workspace.
  const [{ data: tag }, contactOk] = await Promise.all([
    supabase
      .from("tags")
      .select("id")
      .eq("id", tagId)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle(),
    verifyContact(supabase, context.workspace.id, contactId),
  ]);

  if (tag && contactOk) {
    await supabase.from("contact_tags").upsert(
      {
        workspace_id: context.workspace.id,
        contact_id: contactId,
        tag_id: tagId,
      },
      { onConflict: "contact_id,tag_id", ignoreDuplicates: true }
    );
  }

  revalidatePath(detailPath(contactId));
  revalidatePath("/control/crm/contacts");
  redirect(detailPath(contactId));
}

export async function createTagAndAttach(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const name = text(formData, "tag_name");
  if (!contactId) redirect("/control/crm/contacts");
  if (!name) redirect(`${detailPath(contactId)}?error=tag-name`);

  const colorRaw = text(formData, "tag_color") ?? "purple";
  const color: TagColor = (TAG_COLORS as readonly string[]).includes(colorRaw)
    ? (colorRaw as TagColor)
    : "purple";

  if (!(await verifyContact(supabase, context.workspace.id, contactId))) {
    redirect("/control/crm/contacts");
  }

  // Tag names are unique per workspace (case-insensitive). Reuse the
  // existing tag when one matches instead of failing on the constraint.
  const { data: existingTag } = await supabase
    .from("tags")
    .select("id")
    .eq("workspace_id", context.workspace.id)
    .ilike("name", name)
    .maybeSingle();

  let tagId = existingTag?.id as string | undefined;

  if (!tagId) {
    const { data: created, error } = await supabase
      .from("tags")
      .insert({
        workspace_id: context.workspace.id,
        name,
        color,
      })
      .select("id")
      .single();

    if (error || !created) {
      // Lost a race with the unique index — look the tag up once more.
      const { data: raced } = await supabase
        .from("tags")
        .select("id")
        .eq("workspace_id", context.workspace.id)
        .ilike("name", name)
        .maybeSingle();
      if (!raced) {
        redirect(`${detailPath(contactId)}?error=tag-failed`);
      }
      tagId = raced.id as string;
    } else {
      tagId = created.id as string;
    }
  }

  await supabase.from("contact_tags").upsert(
    {
      workspace_id: context.workspace.id,
      contact_id: contactId,
      tag_id: tagId,
    },
    { onConflict: "contact_id,tag_id", ignoreDuplicates: true }
  );

  revalidatePath(detailPath(contactId));
  revalidatePath("/control/crm/contacts");
  redirect(detailPath(contactId));
}

export async function detachTag(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const tagId = text(formData, "tag_id");
  if (!contactId) redirect("/control/crm/contacts");

  if (tagId) {
    await supabase
      .from("contact_tags")
      .delete()
      .eq("contact_id", contactId)
      .eq("tag_id", tagId)
      .eq("workspace_id", context.workspace.id);
  }

  revalidatePath(detailPath(contactId));
  revalidatePath("/control/crm/contacts");
  redirect(detailPath(contactId));
}

// ------------------------------------------------------------------
// Archive / restore / log-contacted
// ------------------------------------------------------------------

export async function archiveContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  if (!contactId) redirect("/control/crm/contacts");

  const { error } = await supabase
    .from("contacts")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${detailPath(contactId)}?error=archive-failed`);
  }

  revalidatePath(detailPath(contactId));
  revalidatePath("/control/crm/contacts");
  redirect(detailPath(contactId));
}

export async function restoreContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  if (!contactId) redirect("/control/crm/contacts");

  const { error } = await supabase
    .from("contacts")
    .update({ archived_at: null })
    .eq("id", contactId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${detailPath(contactId)}?error=restore-failed`);
  }

  revalidatePath(detailPath(contactId));
  revalidatePath("/control/crm/contacts");
  redirect(detailPath(contactId));
}

export async function logContacted(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  if (!contactId) redirect("/control/crm/contacts");

  const { error } = await supabase
    .from("contacts")
    .update({ last_contacted_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${detailPath(contactId)}?error=log-failed`);
  }

  revalidatePath(detailPath(contactId));
  redirect(detailPath(contactId));
}
