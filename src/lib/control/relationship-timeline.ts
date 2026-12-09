import { computeInvoiceTotals, effectiveInvoiceStatus, formatMoney } from "./invoicing";
import { createClient } from "@/lib/supabase/server";
import type { InvoiceStatus } from "@/types/control/invoicing";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Unified relationship timeline.
 *
 * One chronological feed (newest first) for a contact or a company,
 * merged from the real rows that already exist across the app:
 * activities, deals, projects (company only — tasks/projects have no
 * contact link), invoices + their payments, bookings, form
 * submissions, client-portal requests (company, via its portal
 * access rows) and automation executions (which link polymorphically
 * through entity_type/entity_id).
 *
 * Everything is fetched with a fixed set of batched, workspace-scoped
 * queries — no per-row lookups. The merged feed is capped at
 * TIMELINE_LIMIT entries; `total` reports how many entries existed
 * before the cap so the UI can say so honestly.
 *
 * Deal stage *changes* cannot be reconstructed (there is no deal
 * history table), so a deal contributes a "created" entry carrying
 * its current stage, plus a won/lost entry at its updated_at when it
 * has closed. Invoice status is the money-derived effective status
 * (effectiveInvoiceStatus), never the raw stored flag.
 */

export const TIMELINE_LIMIT = 50;

export type TimelineIcon =
  | "note"
  | "call"
  | "meeting"
  | "email"
  | "follow_up"
  | "task"
  | "form"
  | "deal"
  | "project"
  | "invoice"
  | "payment"
  | "booking"
  | "portal"
  | "automation"
  | "created";

export type TimelineEntry = {
  id: string;
  /** ISO timestamp the entry sorts by. */
  at: string;
  icon: TimelineIcon;
  /** Short type label, e.g. "Note", "Deal", "Invoice INV-0003". */
  label: string;
  /** Plain-language sentence describing what happened. */
  text: string;
  href: string | null;
};

export type TimelineResult = {
  entries: TimelineEntry[];
  total: number;
  capped: boolean;
};

type Scope = {
  /** The contact the page is about (null for company pages). */
  contactId: string | null;
  /** The company the page is about (null for contact pages). */
  companyId: string | null;
  /** Contacts whose rows roll up into the feed (the contact itself,
   *  or every contact at the company). */
  contactIds: string[];
};

const ACTIVITY_ICONS: Record<string, TimelineIcon> = {
  note: "note",
  call: "call",
  meeting: "meeting",
  email: "email",
  task: "task",
  follow_up: "follow_up",
  form_submission: "form",
};

const ACTIVITY_LABELS: Record<string, string> = {
  note: "Note",
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  task: "Task",
  follow_up: "Follow-up",
  form_submission: "Form submission",
};

function finish(entries: TimelineEntry[]): TimelineResult {
  const sorted = entries
    .filter((entry) => Number.isFinite(new Date(entry.at).getTime()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return {
    entries: sorted.slice(0, TIMELINE_LIMIT),
    total: sorted.length,
    capped: sorted.length > TIMELINE_LIMIT,
  };
}

function dealMoney(value: number | string, currency: string): string {
  return `${currency} ${Number(value).toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

export async function loadContactTimeline(
  supabase: ServerSupabase,
  workspaceId: string,
  contact: { id: string; created_at: string }
): Promise<TimelineResult> {
  const entries = await collectEntries(supabase, workspaceId, {
    contactId: contact.id,
    companyId: null,
    contactIds: [contact.id],
  });
  entries.push({
    id: `created:contact:${contact.id}`,
    at: contact.created_at,
    icon: "created",
    label: "Contact",
    text: "Contact created.",
    href: null,
  });
  return finish(entries);
}

export async function loadCompanyTimeline(
  supabase: ServerSupabase,
  workspaceId: string,
  company: { id: string; name: string; created_at: string },
  contactIds: string[]
): Promise<TimelineResult> {
  const entries = await collectEntries(supabase, workspaceId, {
    contactId: null,
    companyId: company.id,
    contactIds,
  });
  entries.push({
    id: `created:company:${company.id}`,
    at: company.created_at,
    icon: "created",
    label: "Company",
    text: "Company created.",
    href: null,
  });
  return finish(entries);
}

async function collectEntries(
  supabase: ServerSupabase,
  workspaceId: string,
  scope: Scope
): Promise<TimelineEntry[]> {
  const entries: TimelineEntry[] = [];
  const { contactId, companyId, contactIds } = scope;

  // Each source query is issued twice at most (direct FK + via the
  // scope's contacts) and merged with id dedupe — still a fixed,
  // batched set of round trips.
  async function scopedRows<T extends { id: string }>(
    table: string,
    select: string,
    orderColumn: string
  ): Promise<T[]> {
    const byId = new Map<string, T>();
    const runs: PromiseLike<{ data: unknown }>[] = [];
    if (contactId) {
      runs.push(
        supabase
          .from(table)
          .select(select)
          .eq("workspace_id", workspaceId)
          .eq("contact_id", contactId)
          .order(orderColumn, { ascending: false })
          .limit(100)
      );
    } else if (contactIds.length > 0) {
      runs.push(
        supabase
          .from(table)
          .select(select)
          .eq("workspace_id", workspaceId)
          .in("contact_id", contactIds)
          .order(orderColumn, { ascending: false })
          .limit(100)
      );
    }
    if (companyId) {
      runs.push(
        supabase
          .from(table)
          .select(select)
          .eq("workspace_id", workspaceId)
          .eq("company_id", companyId)
          .order(orderColumn, { ascending: false })
          .limit(100)
      );
    }
    const results = await Promise.all(runs);
    for (const result of results) {
      for (const row of (result.data ?? []) as T[]) byId.set(row.id, row);
    }
    return [...byId.values()];
  }

  // ---- Activities (notes, calls, follow-ups, form submissions) ----
  type ActivityRow = {
    id: string;
    activity_type: string;
    title: string;
    description: string | null;
    created_at: string;
  };
  const activities = await scopedRows<ActivityRow>(
    "activities",
    "id, activity_type, title, description, created_at",
    "created_at"
  );
  for (const activity of activities) {
    entries.push({
      id: `activity:${activity.id}`,
      at: activity.created_at,
      icon: ACTIVITY_ICONS[activity.activity_type] ?? "note",
      label: ACTIVITY_LABELS[activity.activity_type] ?? "Activity",
      text: activity.description
        ? `${activity.title} — ${activity.description}`
        : activity.title,
      href: null,
    });
  }

  // ---- Deals --------------------------------------------------------
  type DealRow = {
    id: string;
    title: string;
    value: number | string;
    currency: string;
    status: string;
    stage_id: string;
    created_at: string;
    updated_at: string;
  };
  const deals = await scopedRows<DealRow>(
    "deals",
    "id, title, value, currency, status, stage_id, created_at, updated_at",
    "created_at"
  );
  if (deals.length > 0) {
    const stageIds = [...new Set(deals.map((deal) => deal.stage_id))];
    const { data: stageRows } = await supabase
      .from("pipeline_stages")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .in("id", stageIds);
    const stageName = new Map(
      (stageRows ?? []).map((stage) => [stage.id as string, stage.name as string])
    );
    for (const deal of deals) {
      const stage = stageName.get(deal.stage_id);
      entries.push({
        id: `deal:${deal.id}:created`,
        at: deal.created_at,
        icon: "deal",
        label: "Deal",
        text: `Deal created — ${deal.title} · ${dealMoney(deal.value, deal.currency)}${
          deal.status === "open" && stage ? ` · now in ${stage}` : ""
        }`,
        href: "/control/pipeline",
      });
      if (deal.status === "won" || deal.status === "lost") {
        entries.push({
          id: `deal:${deal.id}:closed`,
          at: deal.updated_at,
          icon: "deal",
          label: "Deal",
          text: `Deal ${deal.status} — ${deal.title} · ${dealMoney(deal.value, deal.currency)}`,
          href: "/control/pipeline",
        });
      }
    }
  }

  // ---- Invoices + payments ------------------------------------------
  type InvoiceRow = {
    id: string;
    number: string;
    status: string;
    currency: string;
    tax_rate: number | string;
    due_date: string | null;
    created_at: string;
  };
  const invoices = await scopedRows<InvoiceRow>(
    "invoices",
    "id, number, status, currency, tax_rate, due_date, created_at",
    "created_at"
  );
  if (invoices.length > 0) {
    const invoiceIds = invoices.map((invoice) => invoice.id);
    const [{ data: itemRows }, { data: paymentRows }] = await Promise.all([
      supabase
        .from("invoice_items")
        .select("invoice_id, quantity, unit_price_cents")
        .eq("workspace_id", workspaceId)
        .in("invoice_id", invoiceIds),
      supabase
        .from("payments")
        .select("id, invoice_id, amount_cents, paid_at")
        .eq("workspace_id", workspaceId)
        .in("invoice_id", invoiceIds)
        .order("paid_at", { ascending: false })
        .limit(100),
    ]);
    const itemsByInvoice = new Map<string, { quantity: number | string; unit_price_cents: number }[]>();
    for (const item of itemRows ?? []) {
      const list = itemsByInvoice.get(item.invoice_id as string) ?? [];
      list.push(item as { quantity: number | string; unit_price_cents: number });
      itemsByInvoice.set(item.invoice_id as string, list);
    }
    const paidByInvoice = new Map<string, number>();
    for (const payment of paymentRows ?? []) {
      paidByInvoice.set(
        payment.invoice_id as string,
        (paidByInvoice.get(payment.invoice_id as string) ?? 0) +
          (payment.amount_cents as number)
      );
    }
    const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
    for (const invoice of invoices) {
      const totals = computeInvoiceTotals(
        itemsByInvoice.get(invoice.id) ?? [],
        Number(invoice.tax_rate),
        paidByInvoice.get(invoice.id) ?? 0
      );
      const status = effectiveInvoiceStatus(
        invoice.status as InvoiceStatus,
        totals,
        invoice.due_date
      );
      entries.push({
        id: `invoice:${invoice.id}`,
        at: invoice.created_at,
        icon: "invoice",
        label: `Invoice ${invoice.number}`,
        text: `Invoice ${invoice.number} created — ${formatMoney(totals.totalCents, invoice.currency)} · ${status}`,
        href: `/control/invoices/${invoice.id}`,
      });
    }
    for (const payment of paymentRows ?? []) {
      const invoice = invoiceById.get(payment.invoice_id as string);
      if (!invoice) continue;
      entries.push({
        id: `payment:${payment.id as string}`,
        at: payment.paid_at as string,
        icon: "payment",
        label: "Payment",
        text: `Payment of ${formatMoney(payment.amount_cents as number, invoice.currency)} recorded for invoice ${invoice.number}.`,
        href: `/control/invoices/${invoice.id}`,
      });
    }
  }

  // ---- Projects (company scope only — no contact link exists) ------
  if (companyId) {
    const { data: projectRows } = await supabase
      .from("projects")
      .select("id, name, status, created_at")
      .eq("workspace_id", workspaceId)
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(50);
    for (const project of projectRows ?? []) {
      entries.push({
        id: `project:${project.id as string}`,
        at: project.created_at as string,
        icon: "project",
        label: "Project",
        text: `Project created — ${project.name as string} · ${(project.status as string).replace("_", " ")}`,
        href: `/control/projects/${project.id as string}`,
      });
    }
  }

  // ---- Bookings -------------------------------------------------------
  if (contactIds.length > 0) {
    const { data: bookingRows } = await supabase
      .from("bookings")
      .select("id, title, status, starts_at, created_at")
      .eq("workspace_id", workspaceId)
      .in("contact_id", contactIds)
      .order("created_at", { ascending: false })
      .limit(50);
    for (const booking of bookingRows ?? []) {
      const startsAt = booking.starts_at as string | null;
      entries.push({
        id: `booking:${booking.id as string}`,
        at: booking.created_at as string,
        icon: "booking",
        label: "Booking",
        text: `Booking ${booking.status as string} — ${booking.title as string}${
          startsAt ? ` · ${new Date(startsAt).toLocaleString()}` : ""
        }`,
        href: `/control/bookings/${booking.id as string}`,
      });
    }
  }

  // ---- Form submissions ----------------------------------------------
  if (contactIds.length > 0) {
    const { data: submissionRows } = await supabase
      .from("form_submissions")
      .select("id, form_id, created_at")
      .eq("workspace_id", workspaceId)
      .in("contact_id", contactIds)
      .order("created_at", { ascending: false })
      .limit(50);
    const submissions = (submissionRows ?? []) as {
      id: string;
      form_id: string;
      created_at: string;
    }[];
    if (submissions.length > 0) {
      const formIds = [...new Set(submissions.map((row) => row.form_id))];
      const { data: formRows } = await supabase
        .from("forms")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .in("id", formIds);
      const formName = new Map(
        (formRows ?? []).map((form) => [form.id as string, form.name as string])
      );
      for (const submission of submissions) {
        entries.push({
          id: `form:${submission.id}`,
          at: submission.created_at,
          icon: "form",
          label: "Form submission",
          text: `Submitted the form “${formName.get(submission.form_id) ?? "Form"}”.`,
          href: `/control/forms/${submission.form_id}`,
        });
      }
    }
  }

  // ---- Client portal requests (via portal access rows) ---------------
  {
    let accessQuery = supabase
      .from("client_portal_access")
      .select("id")
      .eq("workspace_id", workspaceId);
    if (companyId) {
      accessQuery = accessQuery.eq("company_id", companyId);
    } else if (contactId) {
      accessQuery = accessQuery.eq("contact_id", contactId);
    }
    const { data: accessRows, error: accessError } = await accessQuery;
    const accessIds = (accessRows ?? []).map((row) => row.id as string);
    if (!accessError && accessIds.length > 0) {
      const { data: requestRows } = await supabase
        .from("portal_requests")
        .select("id, title, project_id, created_at")
        .eq("workspace_id", workspaceId)
        .in("access_id", accessIds)
        .order("created_at", { ascending: false })
        .limit(50);
      for (const request of requestRows ?? []) {
        entries.push({
          id: `portal:${request.id as string}`,
          at: request.created_at as string,
          icon: "portal",
          label: "Portal request",
          text: `Client portal request — ${request.title as string}`,
          href: `/control/projects/${request.project_id as string}`,
        });
      }
    }
  }

  // ---- Automation executions ------------------------------------------
  {
    const runs: PromiseLike<{ data: unknown }>[] = [];
    if (contactIds.length > 0) {
      runs.push(
        supabase
          .from("automation_executions")
          .select("id, workflow_id, workflow_name, status, created_at")
          .eq("workspace_id", workspaceId)
          .eq("entity_type", "contact")
          .in("entity_id", contactIds)
          .order("created_at", { ascending: false })
          .limit(50)
      );
    }
    if (companyId) {
      runs.push(
        supabase
          .from("automation_executions")
          .select("id, workflow_id, workflow_name, status, created_at")
          .eq("workspace_id", workspaceId)
          .eq("entity_type", "company")
          .eq("entity_id", companyId)
          .order("created_at", { ascending: false })
          .limit(50)
      );
    }
    const results = await Promise.all(runs);
    const seen = new Set<string>();
    for (const result of results) {
      for (const run of (result.data ?? []) as {
        id: string;
        workflow_id: string;
        workflow_name: string;
        status: string;
        created_at: string;
      }[]) {
        if (seen.has(run.id)) continue;
        seen.add(run.id);
        entries.push({
          id: `automation:${run.id}`,
          at: run.created_at,
          icon: "automation",
          label: "Automation",
          text: `Automation “${run.workflow_name}” ran · ${run.status}`,
          href: `/control/automation/workflows/${run.workflow_id}`,
        });
      }
    }
  }

  return entries;
}
