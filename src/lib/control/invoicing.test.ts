import { describe, expect, it } from "vitest";
import {
  computeInvoiceTotals,
  effectiveInvoiceStatus,
} from "@/lib/control/invoicing";
import type { InvoiceStatus } from "@/types/control/invoicing";

// All money is integer cents. computeInvoiceTotals(items, taxRate, paidCents).

describe("computeInvoiceTotals", () => {
  it("sums line items (quantity x unit price) with no tax and no payments", () => {
    const totals = computeInvoiceTotals(
      [
        { quantity: 2, unit_price_cents: 15000 },
        { quantity: 1, unit_price_cents: 5000 },
      ],
      0,
      0,
    );
    expect(totals).toEqual({
      subtotalCents: 35000,
      taxCents: 0,
      totalCents: 35000,
      paidCents: 0,
      balanceCents: 35000,
    });
  });

  it("applies the tax rate as a percent of the subtotal", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: 1, unit_price_cents: 10000 }],
      10,
      0,
    );
    expect(totals.taxCents).toBe(1000);
    expect(totals.totalCents).toBe(11000);
    expect(totals.balanceCents).toBe(11000);
  });

  it("rounds each line's extension to whole cents", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: 1.5, unit_price_cents: 333 }],
      0,
      0,
    );
    // 1.5 x 333 = 499.5 -> 500
    expect(totals.subtotalCents).toBe(500);
  });

  it("accepts string quantities (form values)", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: "3", unit_price_cents: 1000 }],
      0,
      0,
    );
    expect(totals.subtotalCents).toBe(3000);
  });

  it("subtracts a partial payment from the balance", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: 1, unit_price_cents: 25000 }],
      0,
      10000,
    );
    expect(totals.paidCents).toBe(10000);
    expect(totals.balanceCents).toBe(15000);
  });

  it("reaches a zero balance when payments cover the total incl. tax", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: 1, unit_price_cents: 10000 }],
      20,
      12000,
    );
    expect(totals.totalCents).toBe(12000);
    expect(totals.balanceCents).toBe(0);
  });

  it("lets an overpayment drive the balance negative (credit)", () => {
    const totals = computeInvoiceTotals(
      [{ quantity: 1, unit_price_cents: 10000 }],
      0,
      12500,
    );
    expect(totals.balanceCents).toBe(-2500);
  });

  it("handles an empty invoice (no items, no payments)", () => {
    const totals = computeInvoiceTotals([], 10, 0);
    expect(totals).toEqual({
      subtotalCents: 0,
      taxCents: 0,
      totalCents: 0,
      paidCents: 0,
      balanceCents: 0,
    });
  });
});

describe("effectiveInvoiceStatus", () => {
  // Fixed "today" so due-date comparisons are deterministic.
  const now = new Date("2026-12-10T12:00:00.000Z");
  const settled = { totalCents: 25000, balanceCents: 0 };
  const owing = { totalCents: 25000, balanceCents: 25000 };
  const overpaid = { totalCents: 25000, balanceCents: -500 };

  it("keeps draft as draft even with a balance", () => {
    expect(effectiveInvoiceStatus("draft", owing, "2026-12-01", now)).toBe(
      "draft",
    );
  });

  it("keeps draft as draft even when the money looks settled", () => {
    expect(effectiveInvoiceStatus("draft", settled, null, now)).toBe("draft");
  });

  it("keeps void as void regardless of the money", () => {
    expect(effectiveInvoiceStatus("void", settled, null, now)).toBe("void");
    expect(effectiveInvoiceStatus("void", owing, "2026-12-01", now)).toBe(
      "void",
    );
  });

  it("shows paid when a sent invoice is fully settled", () => {
    expect(effectiveInvoiceStatus("sent", settled, "2026-12-20", now)).toBe(
      "paid",
    );
  });

  it("shows paid when a stored-paid invoice is genuinely settled", () => {
    expect(effectiveInvoiceStatus("paid", settled, "2026-12-20", now)).toBe(
      "paid",
    );
  });

  it("treats an overpayment as paid", () => {
    expect(effectiveInvoiceStatus("sent", overpaid, null, now)).toBe("paid");
  });

  it("never calls a zero-total invoice paid", () => {
    const empty = { totalCents: 0, balanceCents: 0 };
    expect(effectiveInvoiceStatus("sent", empty, null, now)).toBe("sent");
    expect(effectiveInvoiceStatus("paid", empty, null, now)).toBe("paid");
  });

  it("falls back to sent when a stored-paid invoice still has a balance (the INV-0002 case)", () => {
    expect(effectiveInvoiceStatus("paid", owing, "2026-12-14", now)).toBe(
      "sent",
    );
  });

  it("falls back to overdue when a stored-paid invoice with a balance is past its due date", () => {
    expect(effectiveInvoiceStatus("paid", owing, "2026-12-01", now)).toBe(
      "overdue",
    );
  });

  it("does not call it overdue on the due date itself", () => {
    expect(effectiveInvoiceStatus("paid", owing, "2026-12-10", now)).toBe(
      "sent",
    );
  });

  it("falls back to sent when a stored-paid invoice with a balance has no due date", () => {
    expect(effectiveInvoiceStatus("paid", owing, null, now)).toBe("sent");
    expect(effectiveInvoiceStatus("paid", owing, undefined, now)).toBe("sent");
  });

  it("keeps sent as sent while it still has a balance", () => {
    expect(effectiveInvoiceStatus("sent", owing, "2026-12-20", now)).toBe(
      "sent",
    );
  });

  it("never invents overdue for a sent invoice past its due date", () => {
    // The rule deliberately leaves stored 'sent' alone; only a stored
    // 'paid' with a balance can fall back to 'overdue'.
    expect(effectiveInvoiceStatus("sent", owing, "2026-12-01", now)).toBe(
      "sent",
    );
  });

  it("keeps a stored overdue flag when the invoice still owes money", () => {
    const status: InvoiceStatus = "overdue";
    expect(effectiveInvoiceStatus(status, owing, "2026-12-01", now)).toBe(
      "overdue",
    );
  });

  it("shows paid when a stored-overdue invoice has since been settled", () => {
    expect(effectiveInvoiceStatus("overdue", settled, "2026-12-01", now)).toBe(
      "paid",
    );
  });
});
