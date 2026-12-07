"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  computeInvoiceTotals,
  dollarsToCents,
  formatMoney,
} from "@/lib/control/invoicing";
import { emitAutomationEvent } from "@/lib/control/automation";
import { notify } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  INVOICE_STATUSES,
  type InvoiceStatus,
} from "@/types/control/invoicing";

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

function invoicePath(invoiceId: string): string {
  return `/control/invoices/${invoiceId}`;
}

function invoiceStatus(value: string | null): InvoiceStatus | null {
  return (INVOICE_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as InvoiceStatus)
    : null;
}

export async function createInvoice(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  // Invoice number: INV- + zero-padded sequence within the workspace.
  // (Simple count-based sequence; a rare concurrent-create race is accepted.)
  const { count } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", context.workspace.id);

  const number = `INV-${String((count ?? 0) + 1).padStart(4, "0")}`;

  const baseInsert = {
    workspace_id: context.workspace.id,
    number,
    company_id: text(formData, "company_id"),
    contact_id: text(formData, "contact_id"),
    due_date: text(formData, "due_date"),
    tax_rate: numberOr(formData, "tax_rate", 0),
    currency: "EUR",
    notes: text(formData, "notes"),
  };
  const projectId = text(formData, "project_id");

  let data: { id: string } | null = null;
  let error: unknown = null;

  if (projectId) {
    const attempt = await supabase
      .from("invoices")
      .insert({ ...baseInsert, project_id: projectId })
      .select("id")
      .single();
    data = attempt.data;
    error = attempt.error;

    if (error) {
      // Finance column not live yet — retry without the project link,
      // so invoice creation keeps working before the migration runs.
      const retry = await supabase
        .from("invoices")
        .insert(baseInsert)
        .select("id")
        .single();
      data = retry.data;
      error = retry.error;
    }
  } else {
    const attempt = await supabase
      .from("invoices")
      .insert(baseInsert)
      .select("id")
      .single();
    data = attempt.data;
    error = attempt.error;
  }

  if (error || !data) {
    redirect("/control/invoices?error=create-failed");
  }

  // Automation: a new invoice was created.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "invoice_created",
    entityType: "invoice",
    entityId: data.id,
  });

  revalidatePath("/control/invoices");
  redirect(invoicePath(data.id));
}

export async function setInvoiceStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  const status = invoiceStatus(text(formData, "status"));
  if (!id || !status) {
    redirect("/control/invoices");
  }

  const { error } = await supabase
    .from("invoices")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${invoicePath(id)}?error=update-failed`);
  }

  revalidatePath("/control/invoices");
  revalidatePath(invoicePath(id));
  redirect(invoicePath(id));
}

export async function updateInvoiceDetails(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/invoices");
  }

  const baseUpdate = {
    company_id: text(formData, "company_id"),
    contact_id: text(formData, "contact_id"),
    issue_date: text(formData, "issue_date"),
    due_date: text(formData, "due_date"),
    tax_rate: numberOr(formData, "tax_rate", 0),
    currency: "EUR",
    notes: text(formData, "notes"),
  };

  let { error } = await supabase
    .from("invoices")
    .update({ ...baseUpdate, project_id: text(formData, "project_id") })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    // Finance column not live yet — retry with the core fields only,
    // so editing an invoice keeps working before the migration runs.
    ({ error } = await supabase
      .from("invoices")
      .update(baseUpdate)
      .eq("id", id)
      .eq("workspace_id", context.workspace.id));
  }

  if (error) {
    redirect(`${invoicePath(id)}?error=update-failed`);
  }

  revalidatePath("/control/invoices");
  revalidatePath(invoicePath(id));
  redirect(invoicePath(id));
}

export async function addInvoiceItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const invoiceId = text(formData, "invoice_id");
  if (!invoiceId) {
    redirect("/control/invoices");
  }

  const productId = text(formData, "product_id");
  let description = text(formData, "description");
  let unitPriceCents = dollarsToCents(text(formData, "unit_price"));

  // A picked product fills in the description and price when left blank.
  if (productId) {
    const { data: product } = await supabase
      .from("products")
      .select("name, price_cents")
      .eq("id", productId)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle();

    if (product) {
      if (!description) description = product.name as string;
      if (unitPriceCents === null) unitPriceCents = product.price_cents as number;
    }
  }

  if (!description) {
    redirect(`${invoicePath(invoiceId)}?error=item-missing-description`);
  }

  const { error } = await supabase.from("invoice_items").insert({
    workspace_id: context.workspace.id,
    invoice_id: invoiceId,
    product_id: productId,
    description,
    quantity: numberOr(formData, "quantity", 1) || 1,
    unit_price_cents: unitPriceCents ?? 0,
  });

  if (error) {
    redirect(`${invoicePath(invoiceId)}?error=item-failed`);
  }

  revalidatePath(invoicePath(invoiceId));
  redirect(invoicePath(invoiceId));
}

export async function removeInvoiceItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const invoiceId = text(formData, "invoice_id");
  const itemId = text(formData, "item_id");
  if (!invoiceId || !itemId) {
    redirect("/control/invoices");
  }

  await supabase
    .from("invoice_items")
    .delete()
    .eq("id", itemId)
    .eq("invoice_id", invoiceId)
    .eq("workspace_id", context.workspace.id);

  revalidatePath(invoicePath(invoiceId));
  redirect(invoicePath(invoiceId));
}

export async function recordPayment(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const invoiceId = text(formData, "invoice_id");
  const amountCents = dollarsToCents(text(formData, "amount"));
  if (!invoiceId || !amountCents || amountCents <= 0) {
    redirect(
      invoiceId
        ? `${invoicePath(invoiceId)}?error=payment-invalid`
        : "/control/invoices"
    );
  }

  const { error } = await supabase.from("payments").insert({
    workspace_id: context.workspace.id,
    invoice_id: invoiceId,
    amount_cents: amountCents,
    method: text(formData, "method") ?? "manual",
    reference: text(formData, "reference"),
  });

  if (error) {
    redirect(`${invoicePath(invoiceId)}?error=payment-failed`);
  }

  // Auto-complete: a sent/overdue invoice whose balance hits zero is paid.
  const [{ data: invoice }, { data: items }, { data: payments }] =
    await Promise.all([
      supabase
        .from("invoices")
        .select("status, tax_rate, number, created_by, currency")
        .eq("id", invoiceId)
        .eq("workspace_id", context.workspace.id)
        .maybeSingle(),
      supabase
        .from("invoice_items")
        .select("quantity, unit_price_cents")
        .eq("invoice_id", invoiceId)
        .eq("workspace_id", context.workspace.id),
      supabase
        .from("payments")
        .select("amount_cents")
        .eq("invoice_id", invoiceId)
        .eq("workspace_id", context.workspace.id),
    ]);

  // Notify the invoice's creator that money came in (never the person
  // who recorded the payment). Best-effort: notify() never throws.
  if (invoice && invoice.created_by && invoice.created_by !== context.userId) {
    await notify(supabase, {
      workspaceId: context.workspace.id,
      userIds: [invoice.created_by as string],
      type: "payment_received",
      title: `Payment received: ${invoice.number as string} — ${formatMoney(amountCents, invoice.currency as string)}`,
      link: invoicePath(invoiceId),
    });
  }

  if (invoice && (invoice.status === "sent" || invoice.status === "overdue")) {
    const paidCents = (payments ?? []).reduce(
      (sum, payment) => sum + (payment.amount_cents as number),
      0
    );
    const totals = computeInvoiceTotals(
      items ?? [],
      Number(invoice.tax_rate),
      paidCents
    );
    if (totals.balanceCents <= 0) {
      await supabase
        .from("invoices")
        .update({ status: "paid" })
        .eq("id", invoiceId)
        .eq("workspace_id", context.workspace.id);
    }
  }

  // Automation: a payment was recorded against this invoice.
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "payment_received",
    entityType: "invoice",
    entityId: invoiceId,
  });

  revalidatePath("/control/invoices");
  revalidatePath(invoicePath(invoiceId));
  redirect(invoicePath(invoiceId));
}
