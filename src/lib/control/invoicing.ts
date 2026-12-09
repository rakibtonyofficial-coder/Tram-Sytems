import type { InvoiceStatus, InvoiceTotals } from "@/types/control/invoicing";

type LineLike = {
  quantity: number | string;
  unit_price_cents: number;
};

/**
 * Compute subtotal / tax / total / paid / balance for an invoice.
 * All money is integer cents; tax_rate is a percent (e.g. 10 = 10%).
 */
export function computeInvoiceTotals(
  items: LineLike[],
  taxRate: number,
  paidCents: number
): InvoiceTotals {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(Number(item.quantity) * item.unit_price_cents),
    0
  );
  const taxCents = Math.round((subtotalCents * Number(taxRate || 0)) / 100);
  const totalCents = subtotalCents + taxCents;
  const balanceCents = totalCents - paidCents;
  return { subtotalCents, taxCents, totalCents, paidCents, balanceCents };
}

/**
 * The ONE invoice-status rule, applied everywhere the admin app
 * shows or counts an invoice status: the effective status is
 * derived from the money, never trusted from the stored flag
 * alone. This is the TypeScript twin of the CASE expression the
 * client-facing RPCs use (see
 * supabase/migrations/20261208004000_portal_invoice_status_fix.sql):
 *   - draft / void keep their stored flag;
 *   - 'paid' only when genuinely settled: total > 0 and
 *     balance <= 0;
 *   - a stored 'paid' that still has a balance falls back to
 *     'sent', or 'overdue' once its due date has passed;
 *   - anything else keeps its stored flag (a 'sent' past its due
 *     date stays 'sent' — overdue is never invented here).
 * The stored flag in the database is NOT rewritten; this is
 * display derivation only, exactly like the RPC fix.
 */
export function effectiveInvoiceStatus(
  status: InvoiceStatus,
  totals: Pick<InvoiceTotals, "totalCents" | "balanceCents">,
  dueDate: string | null | undefined,
  now: Date = new Date()
): InvoiceStatus {
  if (status === "draft" || status === "void") return status;
  if (totals.totalCents > 0 && totals.balanceCents <= 0) return "paid";
  if (status === "paid" && totals.balanceCents > 0) {
    const today = now.toISOString().slice(0, 10);
    return dueDate && dueDate < today ? "overdue" : "sent";
  }
  return status;
}

/** Format integer cents as a currency string, e.g. 12345 -> "$123.45". */
export function formatMoney(cents: number, currency = "EUR"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** Parse a dollar amount typed into a form ("123.45") into integer cents. */
export function dollarsToCents(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

/** Format integer cents back into a plain dollar string for form defaults. */
export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}
