"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { parseCsv } from "./csv";
import type { SocialProfiles } from "./types";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function socialProfiles(formData: FormData): SocialProfiles {
  const profiles: SocialProfiles = {};
  const linkedin = text(formData, "social_linkedin");
  const facebook = text(formData, "social_facebook");
  const instagram = text(formData, "social_instagram");
  if (linkedin) profiles.linkedin = linkedin;
  if (facebook) profiles.facebook = facebook;
  if (instagram) profiles.instagram = instagram;
  return profiles;
}

function legacyPayload(formData: FormData) {
  return {
    first_name: text(formData, "first_name"),
    last_name: text(formData, "last_name"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    job_title: text(formData, "job_title"),
    company_id: text(formData, "company_id"),
    lifecycle_stage: text(formData, "lifecycle_stage") ?? "lead",
    source: text(formData, "source"),
    notes: text(formData, "notes"),
  };
}

function depthPayload(formData: FormData) {
  return {
    secondary_phone: text(formData, "secondary_phone"),
    department: text(formData, "department"),
    website: text(formData, "website"),
    address: text(formData, "address"),
    city: text(formData, "city"),
    country: text(formData, "country"),
    social_profiles: socialProfiles(formData),
  };
}

export async function createContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const firstName = text(formData, "first_name");
  if (!firstName) {
    redirect("/control/crm/contacts?error=missing-name");
  }

  const legacy = { ...legacyPayload(formData), workspace_id: context.workspace.id };

  // Try the full CRM-depth payload first; if the depth migration is not
  // live yet the insert errors on the unknown columns, so fall back to
  // the legacy fields only — creating a contact must keep working.
  let { data, error } = await supabase
    .from("contacts")
    .insert({ ...legacy, ...depthPayload(formData) })
    .select("id")
    .single();

  if (error) {
    ({ data, error } = await supabase
      .from("contacts")
      .insert(legacy)
      .select("id")
      .single());
  }

  if (error || !data) {
    redirect("/control/crm/contacts?error=create-failed");
  }

  // Automation: a new contact (and a new lead, when it starts life in
  // the lead stage). The engine never throws, so this cannot break
  // contact creation.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "contact_created",
    entityType: "contact",
    entityId: data.id,
  });
  if (legacy.lifecycle_stage === "lead") {
    await emitAutomationEvent(supabase, {
      workspaceId: context.workspace.id,
      userId: context.userId,
      trigger: "lead_created",
      entityType: "contact",
      entityId: data.id,
    });
  }

  revalidatePath("/control/crm/contacts");
  redirect("/control/crm/contacts");
}

export async function updateContact(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/contacts?error=missing-id");
  }

  let { error } = await supabase
    .from("contacts")
    .update({ ...legacyPayload(formData), ...depthPayload(formData) })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    // Depth columns not live yet — retry with the legacy fields only.
    ({ error } = await supabase
      .from("contacts")
      .update(legacyPayload(formData))
      .eq("id", id)
      .eq("workspace_id", context.workspace.id));
  }

  if (error) {
    redirect(`/control/crm/contacts/${id}?error=update-failed`);
  }

  revalidatePath("/control/crm/contacts");
  revalidatePath(`/control/crm/contacts/${id}`);
  redirect(`/control/crm/contacts/${id}`);
}

export async function addContactNote(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const title = text(formData, "title");
  if (!contactId || !title) {
    redirect("/control/crm/contacts");
  }

  await supabase.from("activities").insert({
    workspace_id: context.workspace.id,
    contact_id: contactId,
    activity_type: "note",
    title,
    description: text(formData, "description"),
  });

  revalidatePath(`/control/crm/contacts/${contactId}`);
  redirect(`/control/crm/contacts/${contactId}`);
}

export async function addContactFollowUp(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const contactId = text(formData, "contact_id");
  const title = text(formData, "title");
  const dueRaw = text(formData, "due_at");
  const dueParsed = dueRaw ? new Date(dueRaw) : null;
  const dueAt =
    dueParsed && !Number.isNaN(dueParsed.getTime())
      ? dueParsed.toISOString()
      : null;
  if (!contactId || !title || !dueAt) {
    redirect("/control/crm/contacts");
  }

  await supabase.from("activities").insert({
    workspace_id: context.workspace.id,
    contact_id: contactId,
    activity_type: "follow_up",
    title,
    due_at: dueAt,
    assigned_to: context.userId,
  });

  revalidatePath(`/control/crm/contacts/${contactId}`);
  revalidatePath("/control/follow-ups");
  redirect(`/control/crm/contacts/${contactId}`);
}

// ------------------------------------------------------------------
// CSV import
// ------------------------------------------------------------------

const IMPORT_STAGES = ["lead", "prospect", "customer", "partner", "inactive"];
const IMPORT_ROW_CAP = 500;

// Header aliases, normalised (lowercase, non-letters stripped) → field.
const HEADER_MAP: Record<string, string> = {
  firstname: "first_name",
  lastname: "last_name",
  email: "email",
  emailaddress: "email",
  phone: "phone",
  phonenumber: "phone",
  company: "company",
  companyname: "company",
  jobtitle: "job_title",
  title: "job_title",
  source: "source",
  lifecyclestage: "lifecycle_stage",
  stage: "lifecycle_stage",
};

export async function importContacts(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect("/control/crm/contacts?error=import-failed");
  }

  const rows = parseCsv(await file.text());
  if (rows.length < 2) {
    redirect("/control/crm/contacts?imported=0&skipped=0");
  }

  const header = rows[0].map(
    (cell) => HEADER_MAP[cell.toLowerCase().replace(/[^a-z]/g, "")] ?? null
  );
  const fieldIndex = (field: string) => header.indexOf(field);

  const idx = {
    first_name: fieldIndex("first_name"),
    last_name: fieldIndex("last_name"),
    email: fieldIndex("email"),
    phone: fieldIndex("phone"),
    company: fieldIndex("company"),
    job_title: fieldIndex("job_title"),
    source: fieldIndex("source"),
    lifecycle_stage: fieldIndex("lifecycle_stage"),
  };

  if (idx.first_name === -1) {
    redirect("/control/crm/contacts?error=import-failed");
  }

  const cell = (row: string[], i: number): string | null => {
    if (i === -1) return null;
    const value = (row[i] ?? "").trim();
    return value.length > 0 ? value : null;
  };

  // Company lookup by name (never auto-create companies on import).
  const { data: companies } = await supabase
    .from("companies")
    .select("id, name")
    .eq("workspace_id", context.workspace.id);
  const companyByName = new Map<string, string>();
  for (const company of companies ?? []) {
    companyByName.set(company.name.toLowerCase(), company.id);
  }

  // Existing workspace emails, for duplicate detection.
  const { data: existing } = await supabase
    .from("contacts")
    .select("email")
    .eq("workspace_id", context.workspace.id)
    .not("email", "is", null);
  const seenEmails = new Set<string>();
  for (const contact of existing ?? []) {
    if (contact.email) seenEmails.add(contact.email.toLowerCase());
  }

  const dataRows = rows.slice(1);
  const toInsert: Record<string, unknown>[] = [];
  let skipped = 0;

  dataRows.forEach((row, position) => {
    if (position >= IMPORT_ROW_CAP) {
      skipped++;
      return;
    }

    const firstName = cell(row, idx.first_name);
    if (!firstName) {
      skipped++;
      return;
    }

    const email = cell(row, idx.email);
    if (email) {
      const key = email.toLowerCase();
      if (seenEmails.has(key)) {
        skipped++;
        return;
      }
      seenEmails.add(key);
    }

    const companyName = cell(row, idx.company);
    const stageRaw = cell(row, idx.lifecycle_stage)?.toLowerCase() ?? "lead";

    toInsert.push({
      workspace_id: context.workspace.id,
      first_name: firstName,
      last_name: cell(row, idx.last_name),
      email,
      phone: cell(row, idx.phone),
      job_title: cell(row, idx.job_title),
      company_id: companyName
        ? companyByName.get(companyName.toLowerCase()) ?? null
        : null,
      lifecycle_stage: IMPORT_STAGES.includes(stageRaw) ? stageRaw : "lead",
      source: cell(row, idx.source),
    });
  });

  let imported = 0;
  if (toInsert.length > 0) {
    const { error } = await supabase.from("contacts").insert(toInsert);
    if (error) {
      redirect("/control/crm/contacts?error=import-failed");
    }
    imported = toInsert.length;
  }

  revalidatePath("/control/crm/contacts");
  redirect(`/control/crm/contacts?imported=${imported}&skipped=${skipped}`);
}

// ------------------------------------------------------------------
// Bulk actions (driven by the selectable contacts table)
// ------------------------------------------------------------------

function selectedIds(formData: FormData): string[] {
  return formData
    .getAll("contact_ids")
    .filter((value): value is string => typeof value === "string" && value.length > 0);
}

export async function bulkAddTag(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const ids = selectedIds(formData);
  const tagId = text(formData, "tag_id");
  if (ids.length === 0 || !tagId) {
    redirect("/control/crm/contacts");
  }

  // The tag must belong to this workspace.
  const { data: tag } = await supabase
    .from("tags")
    .select("id")
    .eq("id", tagId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (tag) {
    const rows = ids.map((contactId) => ({
      workspace_id: context.workspace.id,
      contact_id: contactId,
      tag_id: tagId,
    }));
    await supabase
      .from("contact_tags")
      .upsert(rows, { onConflict: "contact_id,tag_id", ignoreDuplicates: true });
  }

  revalidatePath("/control/crm/contacts");
  redirect("/control/crm/contacts");
}

export async function bulkArchive(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const ids = selectedIds(formData);
  if (ids.length > 0) {
    await supabase
      .from("contacts")
      .update({ archived_at: new Date().toISOString() })
      .in("id", ids)
      .eq("workspace_id", context.workspace.id);
  }

  revalidatePath("/control/crm/contacts");
  redirect("/control/crm/contacts");
}
