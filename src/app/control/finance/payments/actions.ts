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

// Methods offered by the invoices module's record-payment form. The
// payments.method column is free text; this list keeps the global
// payments page consistent with the invoice detail page.
const PAYMENT_METHODS = ["manual", "card", "bank", "cash", "other"] as const;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function invoicePath(invoiceId: string): string {
  return `/control/invoices/${invoiceId}`;
}

/**
 * Record a payment from the global Payments page. Mirrors the invoices
 * module's recordPayment exactly: insert the payment, notify the
 * invoice's creator, then flip a sent/overdue invoice to "paid" when
 * its balance reaches zero. Partial payments leave the status alone.
 */
export async function recordPaymentGlobal(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const invoiceId = text(formData, "invoice_id");
  const amountCents = dollarsToCents(text(formData, "amount"));
  if (!invoiceId || !amountCents || amountCents <= 0) {
    redirect("/control/finance/payments?error=payment-invalid");
  }

  const rawMethod = text(formData, "method") ?? "manual";
  const method = (PAYMENT_METHODS as readonly string[]).includes(rawMethod)
    ? rawMethod
    : "manual";
  const reference = text(formData, "reference");

  // Optional payment date (defaults to the DB's now() when omitted).
  const paidDate = text(formData, "paid_at");
  const paidAt =
    paidDate && /^\d{4}-\d{2}-\d{2}$/.test(paidDate)
      ? `${paidDate}T12:00:00.000Z`
      : null;

  const { error } = await supabase.from("payments").insert({
    workspace_id: context.workspace.id,
    invoice_id: invoiceId,
    amount_cents: amountCents,
    method,
    reference,
    ...(paidAt ? { paid_at: paidAt } : {}),
  });

  if (error) {
    redirect("/control/finance/payments?error=payment-failed");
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

  revalidatePath("/control/finance/payments");
  revalidatePath("/control/finance");
  revalidatePath("/control/invoices");
  revalidatePath(invoicePath(invoiceId));
  redirect("/control/finance/payments");
}
