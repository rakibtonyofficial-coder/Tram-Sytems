import type { InvoiceTotals } from "@/types/control/invoicing";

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
