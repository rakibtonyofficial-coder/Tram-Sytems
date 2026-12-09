"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type ContactRow = Record<string, unknown> & {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
};

function str(row: ContactRow, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function fail(step: string): never {
  redirect(`/control/crm/duplicates?error=merge-failed&step=${step}`);
}

/**
 * Merge a duplicate contact into a survivor.
 *
 * The loser is NEVER hard-deleted: every record that references it
 * is re-pointed at the survivor first, the survivor's empty fields
 * are filled from the loser, tags are unioned, a note recording the
 * merge is left on the survivor, and only then is the loser
 * archived. Both contacts must belong to the caller's workspace and
 * the form must carry the explicit confirmation checkbox.
 *
 * Tables re-pointed (every table with a contact_id FK):
 * deals, invoices, proposals, bookings, activities,
 * form_submissions, client_portal_access — plus automation
 * executions, which link polymorphically via
 * entity_type='contact' / entity_id. contact_tags rows are copied
 * (its PK is (contact_id, tag_id), so copies upsert-ignore) and the
 * loser's links are then removed. Tasks have no contact link.
 */
export async function mergeContacts(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const survivorId = text(formData, "survivor_id");
  const loserId = text(formData, "loser_id");
  const confirmed = text(formData, "confirm") === "yes";

  if (!survivorId || !loserId) redirect("/control/crm/duplicates");
  if (survivorId === loserId) {
    redirect("/control/crm/duplicates?error=same-contact");
  }
  if (!confirmed) {
    redirect("/control/crm/duplicates?error=confirm-required");
  }

  const { data: rows } = await supabase
    .from("contacts")
    .select("*")
    .eq("workspace_id", workspaceId)
    .in("id", [survivorId, loserId]);

  const survivor = (rows ?? []).find(
    (row) => row.id === survivorId
  ) as ContactRow | undefined;
  const loser = (rows ?? []).find(
    (row) => row.id === loserId
  ) as ContactRow | undefined;
  if (!survivor || !loser) {
    redirect("/control/crm/duplicates?error=not-found");
  }
  if (loser.archived_at) {
    redirect("/control/crm/duplicates?error=already-archived");
  }

  // ---- 1. Re-point every referencing row at the survivor ----------
  const REASSIGN_TABLES = [
    "deals",
    "invoices",
    "proposals",
    "bookings",
    "activities",
    "form_submissions",
    "client_portal_access",
  ] as const;
  for (const table of REASSIGN_TABLES) {
    const { error } = await supabase
      .from(table)
      .update({ contact_id: survivorId })
      .eq("workspace_id", workspaceId)
      .eq("contact_id", loserId);
    if (error) fail(table);
  }
  const { error: automationError } = await supabase
    .from("automation_executions")
    .update({ entity_id: survivorId })
    .eq("workspace_id", workspaceId)
    .eq("entity_type", "contact")
    .eq("entity_id", loserId);
  if (automationError) fail("automation_executions");

  // ---- 2. Fill the survivor's empty fields from the loser ----------
  const fill = (key: string) => str(survivor, key) ?? str(loser, key);
  const mergedNotes = (() => {
    const own = str(survivor, "notes");
    const other = str(loser, "notes");
    if (!own) return other;
    if (!other || other === own) return own;
    return `${own}\n\n[From merged duplicate]\n${other}`;
  })();
  const survivorCustom = (survivor.custom_fields ?? {}) as Record<
    string,
    unknown
  >;
  const loserCustom = (loser.custom_fields ?? {}) as Record<string, unknown>;

  const legacyPayload = {
    last_name: fill("last_name"),
    email: fill("email"),
    phone: fill("phone"),
    job_title: fill("job_title"),
    company_id: fill("company_id"),
    source: fill("source"),
    assigned_to: fill("assigned_to"),
    notes: mergedNotes,
    custom_fields: { ...loserCustom, ...survivorCustom },
  };

  const survivorSocial = (survivor.social_profiles ?? {}) as Record<
    string,
    unknown
  >;
  const loserSocial = (loser.social_profiles ?? {}) as Record<string, unknown>;
  const num = (row: ContactRow, key: string): number | null =>
    typeof row[key] === "number" ? (row[key] as number) : null;
  const maxNum = (a: number | null, b: number | null) =>
    a === null ? b : b === null ? a : Math.max(a, b);
  const laterDate = (a: string | null, b: string | null) =>
    a === null ? b : b === null ? a : a > b ? a : b;

  const depthPayload = {
    secondary_phone: fill("secondary_phone"),
    department: fill("department"),
    website: fill("website"),
    address: fill("address"),
    city: fill("city"),
    country: fill("country"),
    social_profiles: { ...loserSocial, ...survivorSocial },
    lead_status: fill("lead_status"),
    lead_score: maxNum(num(survivor, "lead_score"), num(loser, "lead_score")),
    budget: num(survivor, "budget") ?? num(loser, "budget"),
    requirements: fill("requirements"),
    expected_timeline: fill("expected_timeline"),
    last_contacted_at: laterDate(
      str(survivor, "last_contacted_at"),
      str(loser, "last_contacted_at")
    ),
  };

  // Same graceful pattern as the rest of CRM: try the full depth
  // payload, fall back to legacy fields if the depth migration is
  // not live in this database yet.
  let { error: fillError } = await supabase
    .from("contacts")
    .update({ ...legacyPayload, ...depthPayload })
    .eq("workspace_id", workspaceId)
    .eq("id", survivorId);
  if (fillError) {
    ({ error: fillError } = await supabase
      .from("contacts")
      .update(legacyPayload)
      .eq("workspace_id", workspaceId)
      .eq("id", survivorId));
  }
  if (fillError) fail("contacts");

  // ---- 3. Union the tags -------------------------------------------
  const { data: loserTags, error: tagsError } = await supabase
    .from("contact_tags")
    .select("tag_id")
    .eq("workspace_id", workspaceId)
    .eq("contact_id", loserId);
  if (!tagsError && (loserTags ?? []).length > 0) {
    const { error: copyError } = await supabase.from("contact_tags").upsert(
      (loserTags ?? []).map((row) => ({
        workspace_id: workspaceId,
        contact_id: survivorId,
        tag_id: row.tag_id as string,
      })),
      { onConflict: "contact_id,tag_id", ignoreDuplicates: true }
    );
    if (copyError) fail("contact_tags");
    await supabase
      .from("contact_tags")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("contact_id", loserId);
  }

  // ---- 4. Leave a merge note on the survivor -------------------------
  const loserName = contactName(loser);
  await supabase.from("activities").insert({
    workspace_id: workspaceId,
    contact_id: survivorId,
    activity_type: "note",
    title: `Merged duplicate contact “${loserName}”`,
    description: [
      `Duplicate record for ${loserName} was merged into this contact and archived.`,
      loser.email ? `Email: ${loser.email}.` : null,
      loser.phone ? `Phone: ${loser.phone}.` : null,
      "Deals, invoices, proposals, bookings, activities, form submissions, portal access and tags were moved here.",
    ]
      .filter(Boolean)
      .join(" "),
  });

  // ---- 5. Archive the loser (never hard-delete) ----------------------
  const { error: archiveError } = await supabase
    .from("contacts")
    .update({ archived_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("id", loserId);
  if (archiveError) {
    // Depth migration not live: fall back to the inactive stage so
    // the loser still leaves the active lists.
    const { error: fallbackError } = await supabase
      .from("contacts")
      .update({ lifecycle_stage: "inactive" })
      .eq("workspace_id", workspaceId)
      .eq("id", loserId);
    if (fallbackError) fail("archive");
  }

  revalidatePath("/control/crm/duplicates");
  revalidatePath("/control/crm/contacts");
  revalidatePath("/control/crm/leads");
  revalidatePath(`/control/crm/contacts/${survivorId}`);
  redirect(`/control/crm/duplicates?merged=${survivorId}`);
}
