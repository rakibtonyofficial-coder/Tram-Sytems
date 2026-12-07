"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Leads are contacts with lifecycle_stage = 'lead'. The lead-only
// columns (lead_status, lead_score, budget, requirements,
// expected_timeline, archived_at) arrive with the CRM depth migration
// (supabase/migrations/20261207001000_crm_depth.sql).

// NOTE: kept unexported — a "use server" module may only export
// async functions. The leads page keeps its own copy for rendering.
const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "unqualified",
  "nurturing",
  "converted",
  "lost",
] as const;

type LeadStatus = (typeof LEAD_STATUSES)[number];

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseScore(raw: string | null): number | null {
  if (!raw) return null;
  const value = Math.round(Number(raw));
  if (!Number.isFinite(value)) return null;
  return Math.min(100, Math.max(0, value));
}

function parseMoney(raw: string | null): number | null {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function parseStatus(raw: string | null): LeadStatus | null {
  if (!raw) return null;
  return (LEAD_STATUSES as readonly string[]).includes(raw)
    ? (raw as LeadStatus)
    : null;
}

function revalidateLead(id: string) {
  revalidatePath("/control/crm/leads");
  revalidatePath("/control/crm/contacts");
  revalidatePath(`/control/crm/contacts/${id}`);
}

export async function createLead(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const firstName = text(formData, "first_name");
  if (!firstName) {
    redirect("/control/crm/leads?error=missing-name");
  }

  const { data: createdLead, error } = await supabase
    .from("contacts")
    .insert({
      workspace_id: context.workspace.id,
      first_name: firstName,
      last_name: text(formData, "last_name"),
      email: text(formData, "email"),
      phone: text(formData, "phone"),
      company_id: text(formData, "company_id"),
      lifecycle_stage: "lead",
      source: text(formData, "source"),
      lead_status: parseStatus(text(formData, "lead_status")) ?? "new",
      lead_score: parseScore(text(formData, "lead_score")),
      budget: parseMoney(text(formData, "budget")),
      requirements: text(formData, "requirements"),
      expected_timeline: text(formData, "expected_timeline"),
    })
    .select("id")
    .single();

  if (error || !createdLead) {
    redirect("/control/crm/leads?error=create-failed");
  }

  // Automation: a lead created here is both a contact and a lead event.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "contact_created",
    entityType: "contact",
    entityId: createdLead.id as string,
  });
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "lead_created",
    entityType: "contact",
    entityId: createdLead.id as string,
  });

  revalidatePath("/control/crm/leads");
  revalidatePath("/control/crm/contacts");
  redirect("/control/crm/leads");
}

export async function updateLeadStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/leads");
  }

  const { error } = await supabase
    .from("contacts")
    .update({ lead_status: parseStatus(text(formData, "lead_status")) })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .eq("lifecycle_stage", "lead");

  if (error) {
    redirect("/control/crm/leads?error=update-failed");
  }

  revalidateLead(id);
  redirect("/control/crm/leads");
}

export async function updateLeadScore(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/leads");
  }

  const { error } = await supabase
    .from("contacts")
    .update({ lead_score: parseScore(text(formData, "lead_score")) })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .eq("lifecycle_stage", "lead");

  if (error) {
    redirect("/control/crm/leads?error=update-failed");
  }

  revalidateLead(id);
  redirect("/control/crm/leads");
}

export async function assignLead(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/leads");
  }

  const ownerId = text(formData, "assigned_to");

  // Only workspace members can own a lead — never trust the submitted
  // user id on its own.
  if (ownerId) {
    const { data: membership } = await supabase
      .from("workspace_members")
      .select("id")
      .eq("workspace_id", context.workspace.id)
      .eq("user_id", ownerId)
      .maybeSingle();
    if (!membership) {
      redirect("/control/crm/leads?error=invalid-owner");
    }
  }

  const { error } = await supabase
    .from("contacts")
    .update({ assigned_to: ownerId })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .eq("lifecycle_stage", "lead");

  if (error) {
    redirect("/control/crm/leads?error=update-failed");
  }

  revalidateLead(id);
  redirect("/control/crm/leads");
}

// Same stage-name → deal-status rule as the pipeline board actions.
function statusForStageName(stageName: string): "open" | "won" | "lost" {
  const normalized = stageName.trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

export async function convertLead(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/leads?error=lead-not-found");
  }

  const { data: lead } = await supabase
    .from("contacts")
    .select(
      "id, first_name, last_name, company_id, assigned_to, budget, lead_status"
    )
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .eq("lifecycle_stage", "lead")
    .maybeSingle();

  if (!lead) {
    redirect("/control/crm/leads?error=lead-not-found");
  }

  // Default pipeline first, otherwise the earliest one in the workspace.
  const { data: pipeline } = await supabase
    .from("pipelines")
    .select("id")
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!pipeline) {
    redirect("/control/crm/leads?error=no-pipeline");
  }

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipeline.id)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!stage) {
    redirect("/control/crm/leads?error=no-pipeline");
  }

  const leadName =
    [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "Lead";
  const title = text(formData, "deal_title") ?? `${leadName} — Deal`;
  const value =
    parseMoney(text(formData, "deal_value")) ??
    (lead.budget != null ? Number(lead.budget) : 0);

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .insert({
      workspace_id: workspaceId,
      pipeline_id: pipeline.id,
      stage_id: stage.id,
      contact_id: lead.id,
      company_id: lead.company_id,
      title,
      value,
      currency: "EUR",
      status: statusForStageName(stage.name),
      assigned_to: lead.assigned_to,
      description: "Converted from lead",
    })
    .select("id")
    .single();

  if (dealError || !deal) {
    redirect("/control/crm/leads?error=convert-failed");
  }

  // Conversion keeps the contact record — and its whole activity
  // history — intact. Only lead_status flips to 'converted';
  // lifecycle_stage deliberately stays 'lead' so nothing about the
  // original lead is lost or rewritten.
  await supabase
    .from("contacts")
    .update({ lead_status: "converted" })
    .eq("id", lead.id)
    .eq("workspace_id", workspaceId);

  // Automation: converting a lead creates a deal.
  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "deal_created",
    entityType: "deal",
    entityId: deal.id,
  });

  revalidateLead(lead.id);
  revalidatePath("/control/pipeline");
  redirect(`/control/pipeline/${deal.id}`);
}
