"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { dollarsToCents } from "@/lib/control/invoicing";
import {
  computeProposalTotals,
  proposalProjectMarker,
} from "@/lib/control/proposals";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Proposal } from "@/types/control/proposals";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function numberOr(formData: FormData, key: string, fallback: number): number {
  const raw = text(formData, key);
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function listPath(): string {
  return "/control/sales/proposals";
}

function proposalPath(proposalId: string): string {
  return `/control/sales/proposals/${proposalId}`;
}

function statusForStageName(stageName: string): "open" | "won" | "lost" {
  const normalized = stageName.trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

async function loadProposal(
  supabase: SupabaseServerClient,
  workspaceId: string,
  id: string
): Promise<Proposal | null> {
  const { data } = await supabase
    .from("proposals")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return (data as Proposal | null) ?? null;
}

async function nextProposalNumber(
  supabase: SupabaseServerClient,
  workspaceId: string
): Promise<string> {
  // Proposal number: PROP- + zero-padded sequence within the workspace.
  // (Simple count-based sequence, same approach as invoice numbers.)
  const { count } = await supabase
    .from("proposals")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return `PROP-${String((count ?? 0) + 1).padStart(4, "0")}`;
}

/** Has this proposal already been converted into a project? */
async function findConvertedProject(
  supabase: SupabaseServerClient,
  workspaceId: string,
  proposalId: string
): Promise<{ id: string } | null> {
  const { data } = await supabase
    .from("projects")
    .select("id")
    .eq("workspace_id", workspaceId)
    .ilike("description", `%${proposalProjectMarker(proposalId)}%`)
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function createProposal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const title = text(formData, "title");
  if (!title) {
    redirect(`${listPath()}?error=missing-title`);
  }

  const number = await nextProposalNumber(supabase, context.workspace.id);

  const { data, error } = await supabase
    .from("proposals")
    .insert({
      workspace_id: context.workspace.id,
      number,
      title,
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      currency: text(formData, "currency") ?? "EUR",
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=create-failed`);
  }

  revalidatePath(listPath());
  redirect(proposalPath(data.id));
}

/** Copies a proposal's line items onto another proposal, in order. */
async function copyProposalItems(
  supabase: SupabaseServerClient,
  workspaceId: string,
  sourceId: string,
  targetId: string
): Promise<void> {
  const { data: items } = await supabase
    .from("proposal_items")
    .select("product_id, name, description, quantity, unit_price_cents, position")
    .eq("proposal_id", sourceId)
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true });

  if (items && items.length > 0) {
    await supabase.from("proposal_items").insert(
      items.map((item) => ({
        workspace_id: workspaceId,
        proposal_id: targetId,
        product_id: item.product_id,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unit_price_cents: item.unit_price_cents,
        position: item.position,
      }))
    );
  }
}

export async function duplicateProposal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const source = await loadProposal(supabase, workspaceId, id);
  if (!source) {
    redirect(`${listPath()}?error=not-found`);
  }

  const number = await nextProposalNumber(supabase, workspaceId);

  const { data: copy, error } = await supabase
    .from("proposals")
    .insert({
      workspace_id: workspaceId,
      number,
      contact_id: source.contact_id,
      company_id: source.company_id,
      title: `${source.title} (copy)`,
      currency: source.currency,
      tax_rate: source.tax_rate,
      discount_percent: source.discount_percent,
      terms: source.terms,
      notes: source.notes,
      issue_date: source.issue_date,
      expiry_date: source.expiry_date,
    })
    .select("id")
    .single();

  if (error || !copy) {
    redirect(`${listPath()}?error=duplicate-failed`);
  }

  await copyProposalItems(supabase, workspaceId, source.id, copy.id);

  revalidatePath(listPath());
  redirect(proposalPath(copy.id));
}

/** Saves a copy of a proposal as a reusable template: same title,
 *  line items, tax, discount, terms and notes — but no client, no
 *  deal link, no expiry. Templates never leave draft. */
export async function saveProposalAsTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const source = await loadProposal(supabase, workspaceId, id);
  if (!source) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (source.is_template) {
    redirect(`${proposalPath(id)}?error=already-template`);
  }

  const number = await nextProposalNumber(supabase, workspaceId);

  const { data: copy, error } = await supabase
    .from("proposals")
    .insert({
      workspace_id: workspaceId,
      number,
      title: source.title,
      currency: source.currency,
      tax_rate: source.tax_rate,
      discount_percent: source.discount_percent,
      terms: source.terms,
      notes: source.notes,
      is_template: true,
    })
    .select("id")
    .single();

  if (error || !copy) {
    // is_template arrives with the Sales Complete migration
    // (20261210090000_sales_complete.sql); until it runs the insert
    // fails on the unknown column — say so honestly.
    redirect(`${proposalPath(id)}?error=templates-not-live`);
  }

  await copyProposalItems(supabase, workspaceId, source.id, copy.id);

  revalidatePath(listPath());
  redirect(proposalPath(copy.id));
}

/** Creates a fresh draft proposal from a template, copying the
 *  template's content and items. Client links come from the form
 *  (optional — they can also be set on the new proposal's page). */
export async function createProposalFromTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const templateId = text(formData, "template_id");
  if (!templateId) {
    redirect(listPath());
  }

  const template = await loadProposal(supabase, workspaceId, templateId);
  if (!template) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (template.is_template !== true) {
    // Also the pre-migration state: the flag is absent, so nothing
    // can be confirmed as a template yet.
    redirect(`${listPath()}?error=templates-not-live`);
  }

  const number = await nextProposalNumber(supabase, workspaceId);

  const { data: created, error } = await supabase
    .from("proposals")
    .insert({
      workspace_id: workspaceId,
      number,
      title: text(formData, "title") ?? template.title,
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      currency: template.currency,
      tax_rate: template.tax_rate,
      discount_percent: template.discount_percent,
      terms: template.terms,
      notes: template.notes,
      is_template: false,
    })
    .select("id")
    .single();

  if (error || !created) {
    redirect(`${listPath()}?error=create-failed`);
  }

  await copyProposalItems(supabase, workspaceId, template.id, created.id);

  revalidatePath(listPath());
  redirect(proposalPath(created.id));
}

export async function updateProposal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, id);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "draft") {
    redirect(`${proposalPath(id)}?error=not-editable`);
  }

  const title = text(formData, "title");
  if (!title) {
    redirect(`${proposalPath(id)}?error=missing-title`);
  }

  const discount = Math.min(numberOr(formData, "discount_percent", 0), 100);

  const { error } = await supabase
    .from("proposals")
    .update({
      title,
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      currency: text(formData, "currency") ?? proposal.currency,
      issue_date: text(formData, "issue_date") ?? proposal.issue_date,
      expiry_date: text(formData, "expiry_date"),
      tax_rate: numberOr(formData, "tax_rate", 0),
      discount_percent: discount,
      terms: text(formData, "terms"),
      notes: text(formData, "notes"),
    })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${proposalPath(id)}?error=update-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(proposalPath(id));
  redirect(proposalPath(id));
}

export async function markProposalSent(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, id);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  // "Sent" here means the shareable link is live for the client. We never
  // claim an email was sent — no email provider confirms delivery.
  if (proposal.is_template) {
    redirect(`${proposalPath(id)}?error=is-template`);
  }
  if (proposal.status !== "draft") {
    redirect(`${proposalPath(id)}?error=not-draft`);
  }

  const { error } = await supabase
    .from("proposals")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${proposalPath(id)}?error=update-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(proposalPath(id));
  redirect(proposalPath(id));
}

export async function deleteProposal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, id);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "draft") {
    redirect(`${proposalPath(id)}?error=not-draft`);
  }

  const { error } = await supabase
    .from("proposals")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${proposalPath(id)}?error=delete-failed`);
  }

  revalidatePath(listPath());
  redirect(listPath());
}

export async function addProposalItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const proposalId = text(formData, "proposal_id");
  if (!proposalId) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, proposalId);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "draft") {
    redirect(`${proposalPath(proposalId)}?error=not-editable`);
  }

  const productId = text(formData, "product_id");
  let name = text(formData, "name");
  let unitPriceCents = dollarsToCents(text(formData, "unit_price"));

  // A picked product fills in the name and price when left blank.
  if (productId) {
    const { data: product } = await supabase
      .from("products")
      .select("name, price_cents")
      .eq("id", productId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    if (product) {
      if (!name) name = product.name as string;
      if (unitPriceCents === null) unitPriceCents = product.price_cents as number;
    }
  }

  if (!name) {
    redirect(`${proposalPath(proposalId)}?error=item-missing-name`);
  }

  const { count } = await supabase
    .from("proposal_items")
    .select("id", { count: "exact", head: true })
    .eq("proposal_id", proposalId)
    .eq("workspace_id", workspaceId);

  const { error } = await supabase.from("proposal_items").insert({
    workspace_id: workspaceId,
    proposal_id: proposalId,
    product_id: productId,
    name,
    description: text(formData, "description"),
    quantity: numberOr(formData, "quantity", 1) || 1,
    unit_price_cents: unitPriceCents ?? 0,
    position: count ?? 0,
  });

  if (error) {
    redirect(`${proposalPath(proposalId)}?error=item-failed`);
  }

  revalidatePath(proposalPath(proposalId));
  redirect(proposalPath(proposalId));
}

export async function removeProposalItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const proposalId = text(formData, "proposal_id");
  const itemId = text(formData, "item_id");
  if (!proposalId || !itemId) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, proposalId);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "draft") {
    redirect(`${proposalPath(proposalId)}?error=not-editable`);
  }

  await supabase
    .from("proposal_items")
    .delete()
    .eq("id", itemId)
    .eq("proposal_id", proposalId)
    .eq("workspace_id", workspaceId);

  revalidatePath(proposalPath(proposalId));
  redirect(proposalPath(proposalId));
}

export async function convertToDeal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, id);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "accepted") {
    redirect(`${proposalPath(id)}?error=not-accepted`);
  }
  // One conversion per proposal: a deal link or an earlier project
  // conversion both block any further conversion.
  if (proposal.deal_id) {
    redirect(`${proposalPath(id)}?error=already-converted`);
  }
  const existingProject = await findConvertedProject(supabase, workspaceId, id);
  if (existingProject) {
    redirect(`${proposalPath(id)}?error=already-converted`);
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
    redirect(`${proposalPath(id)}?error=no-pipeline`);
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
    redirect(`${proposalPath(id)}?error=no-pipeline`);
  }

  const { data: items } = await supabase
    .from("proposal_items")
    .select("quantity, unit_price_cents")
    .eq("proposal_id", id)
    .eq("workspace_id", workspaceId);

  const totals = computeProposalTotals(
    items ?? [],
    Number(proposal.tax_rate),
    Number(proposal.discount_percent)
  );

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .insert({
      workspace_id: workspaceId,
      pipeline_id: pipeline.id,
      stage_id: stage.id,
      contact_id: proposal.contact_id,
      company_id: proposal.company_id,
      title: proposal.title,
      value: totals.totalCents / 100,
      currency: proposal.currency,
      status: statusForStageName(stage.name as string),
      description: `Converted from proposal ${proposal.number}`,
    })
    .select("id")
    .single();

  if (dealError || !deal) {
    redirect(`${proposalPath(id)}?error=convert-failed`);
  }

  await supabase
    .from("proposals")
    .update({ deal_id: deal.id })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  // Automation: converting the proposal created a deal.
  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "deal_created",
    entityType: "deal",
    entityId: deal.id,
  });

  revalidatePath(listPath());
  revalidatePath(proposalPath(id));
  revalidatePath("/control/pipeline");
  redirect(`/control/pipeline/${deal.id}`);
}

export async function convertToProject(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const proposal = await loadProposal(supabase, workspaceId, id);
  if (!proposal) {
    redirect(`${listPath()}?error=not-found`);
  }
  if (proposal.status !== "accepted") {
    redirect(`${proposalPath(id)}?error=not-accepted`);
  }
  // One conversion per proposal (see convertToDeal).
  if (proposal.deal_id) {
    redirect(`${proposalPath(id)}?error=already-converted`);
  }
  const existingProject = await findConvertedProject(supabase, workspaceId, id);
  if (existingProject) {
    redirect(`${proposalPath(id)}?error=already-converted`);
  }

  // Projects have no proposal column, so the conversion is recorded with
  // a marker in the project description (see proposalProjectMarker).
  const description = [
    `Created from proposal ${proposal.number} ${proposalProjectMarker(id)}`,
    proposal.notes,
  ]
    .filter(Boolean)
    .join("\n\n");

  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      workspace_id: workspaceId,
      name: proposal.title,
      description,
      company_id: proposal.company_id,
      status: "planning",
    })
    .select("id")
    .single();

  if (error || !project) {
    redirect(`${proposalPath(id)}?error=convert-failed`);
  }

  // Automation: converting the proposal created a project.
  await emitAutomationEvent(supabase, {
    workspaceId,
    userId: context.userId,
    trigger: "project_created",
    entityType: "project",
    entityId: project.id,
  });

  revalidatePath(listPath());
  revalidatePath(proposalPath(id));
  revalidatePath("/control/projects");
  redirect(`/control/projects/${project.id}`);
}
