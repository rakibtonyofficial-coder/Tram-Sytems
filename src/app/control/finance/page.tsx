import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  computeInvoiceTotals,
  effectiveInvoiceStatus,
  formatMoney,
} from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { InvoiceStatus, InvoiceTotals } from "@/types/control/invoicing";
import { CalendarDays, Receipt, Scale, Wallet } from "lucide-react";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type InvoiceRow = {
  id: string;
  number: string;
  status: string;
  currency: string;
  tax_rate: number;
  due_date: string | null;
  companies: { name: string } | null;
  contacts: { first_name: string; last_name: string | null } | null;
};

type PaymentRow = {
  id: string;
  invoice_id: string;
  amount_cents: number;
  method: string;
  paid_at: string;
};

type CurrencyFigures = {
  collectedAll: number;
  collectedMonth: number;
  invoicedTotal: number;
  outstanding: number;
  overdueAmount: number;
  overdueCount: number;
  expensesMonth: number;
};

function emptyFigures(): CurrencyFigures {
  return {
    collectedAll: 0,
    collectedMonth: 0,
    invoicedTotal: 0,
    outstanding: 0,
    overdueAmount: 0,
    overdueCount: 0,
    expensesMonth: 0,
  };
}

function clientName(invoice: InvoiceRow): string {
  return (
    invoice.companies?.name ??
    (invoice.contacts ? contactName(invoice.contacts) : "No client linked")
  );
}

/** "Plus €1,200.00 in EUR · £300.00 in GBP" for non-headline currencies. */
function othersNote(
  figures: Map<string, CurrencyFigures>,
  headline: string,
  pick: (f: CurrencyFigures) => number,
  isCount = false
): string | null {
  const parts: string[] = [];
  for (const [currency, f] of figures) {
    if (currency === headline) continue;
    const value = pick(f);
    if (value > 0) {
      parts.push(
        isCount ? `${value} in ${currency}` : `${formatMoney(value, currency)} in ${currency}`
      );
    }
  }
  return parts.length > 0 ? `Plus ${parts.join(" · ")}` : null;
}

function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function FinanceOverviewPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  // Expenses arrive with the Finance migration; until it runs the query
  // errors and every expense figure below honestly reads as zero. The
  // expenses query is independent, so it rides along in the same batch.
  const [
    { data: invoiceData },
    { data: itemRows },
    { data: paymentRows },
    { data: expenseRows, error: expensesError },
  ] = await Promise.all([
    supabase
      .from("invoices")
      .select(
        "id, number, status, currency, tax_rate, due_date, companies(name), contacts(first_name, last_name)",
      )
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("invoice_items")
      .select("invoice_id, quantity, unit_price_cents")
      .eq("workspace_id", context.workspace.id),
    supabase
      .from("payments")
      .select("id, invoice_id, amount_cents, method, paid_at")
      .eq("workspace_id", context.workspace.id)
      .order("paid_at", { ascending: false })
      .limit(1000),
    supabase
      .from("expenses")
      .select("amount_cents, currency, expense_date")
      .eq("workspace_id", context.workspace.id)
      .limit(1000),
  ]);

  const invoices = (invoiceData ?? []) as unknown as InvoiceRow[];
  const payments = (paymentRows ?? []) as PaymentRow[];
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const expensesLive = !expensesError;
  const expenses = expensesLive ? (expenseRows ?? []) : [];

  const itemsByInvoice = new Map<
    string,
    { quantity: number; unit_price_cents: number }[]
  >();
  for (const row of itemRows ?? []) {
    const list = itemsByInvoice.get(row.invoice_id) ?? [];
    list.push({
      quantity: Number(row.quantity),
      unit_price_cents: row.unit_price_cents,
    });
    itemsByInvoice.set(row.invoice_id, list);
  }

  const paidByInvoice = new Map<string, number>();
  for (const payment of payments) {
    paidByInvoice.set(
      payment.invoice_id,
      (paidByInvoice.get(payment.invoice_id) ?? 0) + payment.amount_cents
    );
  }

  const totalsByInvoice = new Map<string, InvoiceTotals>();
  for (const invoice of invoices) {
    totalsByInvoice.set(
      invoice.id,
      computeInvoiceTotals(
        itemsByInvoice.get(invoice.id) ?? [],
        Number(invoice.tax_rate),
        paidByInvoice.get(invoice.id) ?? 0
      )
    );
  }

  // Effective status per invoice, derived from the money (the one
  // rule — see effectiveInvoiceStatus). Every status-based figure
  // and list below reads from this map, never the stored flag, so
  // a stored 'paid' with a balance still counts as money waiting.
  const derivedStatusByInvoice = new Map<string, InvoiceStatus>();
  for (const invoice of invoices) {
    const totals = totalsByInvoice.get(invoice.id);
    if (!totals) continue;
    derivedStatusByInvoice.set(
      invoice.id,
      effectiveInvoiceStatus(
        invoice.status as InvoiceStatus,
        totals,
        invoice.due_date
      )
    );
  }

  // Headline currency: the one used by the most invoices. Every figure is
  // computed per currency and never merged across currencies.
  const invoiceCountByCurrency = new Map<string, number>();
  for (const invoice of invoices) {
    invoiceCountByCurrency.set(
      invoice.currency,
      (invoiceCountByCurrency.get(invoice.currency) ?? 0) + 1
    );
  }
  let headline = "EUR";
  let headlineCount = -1;
  for (const [currency, count] of invoiceCountByCurrency) {
    if (
      count > headlineCount ||
      (count === headlineCount && currency < headline)
    ) {
      headline = currency;
      headlineCount = count;
    }
  }

  const figures = new Map<string, CurrencyFigures>();
  const figuresFor = (currency: string): CurrencyFigures => {
    const existing = figures.get(currency);
    if (existing) return existing;
    const created = emptyFigures();
    figures.set(currency, created);
    return created;
  };

  for (const invoice of invoices) {
    const f = figuresFor(invoice.currency);
    const totals = totalsByInvoice.get(invoice.id);
    if (!totals) continue;
    const derived = derivedStatusByInvoice.get(invoice.id);
    if (derived !== "void") {
      f.invoicedTotal += totals.totalCents;
    }
    if (derived === "sent" || derived === "overdue") {
      const balance = Math.max(totals.balanceCents, 0);
      f.outstanding += balance;
      if (invoice.due_date && invoice.due_date < today) {
        f.overdueCount += 1;
        f.overdueAmount += balance;
      }
    }
  }

  for (const payment of payments) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (!invoice) continue;
    const f = figuresFor(invoice.currency);
    f.collectedAll += payment.amount_cents;
    if (payment.paid_at.slice(0, 7) === currentMonth) {
      f.collectedMonth += payment.amount_cents;
    }
  }

  for (const expense of expenses) {
    if ((expense.expense_date as string).slice(0, 7) === currentMonth) {
      figuresFor(expense.currency as string).expensesMonth +=
        expense.amount_cents as number;
    }
  }

  const head = figuresFor(headline);
  const netMonth = head.collectedMonth - head.expensesMonth;
  const otherExpensesNote = othersNote(figures, headline, (f) => f.expensesMonth);
  const paidInvoiceCount = invoices.filter(
    (invoice) => derivedStatusByInvoice.get(invoice.id) === "paid"
  ).length;

  // ---- Cash flow: last 6 months, headline currency ----------------------
  const monthKeys: string[] = [];
  {
    const [year, month] = currentMonth.split("-").map(Number);
    for (let back = 5; back >= 0; back--) {
      const d = new Date(Date.UTC(year, month - 1 - back, 1));
      monthKeys.push(d.toISOString().slice(0, 7));
    }
  }
  const collectedByMonth = new Map<string, number>();
  for (const payment of payments) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (!invoice || invoice.currency !== headline) continue;
    const key = payment.paid_at.slice(0, 7);
    collectedByMonth.set(key, (collectedByMonth.get(key) ?? 0) + payment.amount_cents);
  }
  const expensesByMonth = new Map<string, number>();
  for (const expense of expenses) {
    if ((expense.currency as string) !== headline) continue;
    const key = (expense.expense_date as string).slice(0, 7);
    expensesByMonth.set(
      key,
      (expensesByMonth.get(key) ?? 0) + (expense.amount_cents as number)
    );
  }
  const cashFlow = monthKeys.map((key) => {
    const collected = collectedByMonth.get(key) ?? 0;
    const spent = expensesByMonth.get(key) ?? 0;
    return { key, collected, spent, net: collected - spent };
  });
  const barMax = Math.max(
    1,
    ...cashFlow.map((row) => Math.max(row.collected, row.spent))
  );

  // ---- Lists -------------------------------------------------------------
  const recentPayments = payments.slice(0, 5);
  const outstandingInvoices = invoices
    .filter(
      (invoice) =>
        invoice.currency === headline &&
        (derivedStatusByInvoice.get(invoice.id) === "sent" ||
          derivedStatusByInvoice.get(invoice.id) === "overdue") &&
        (totalsByInvoice.get(invoice.id)?.balanceCents ?? 0) > 0
    )
    .sort(
      (a, b) =>
        (totalsByInvoice.get(b.id)?.balanceCents ?? 0) -
        (totalsByInvoice.get(a.id)?.balanceCents ?? 0)
    )
    .slice(0, 5);
  const otherOutstandingNote = othersNote(
    figures,
    headline,
    (f) => f.outstanding
  );

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Wallet size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Finance</h1>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/finance/payments" className={ui.btnGhost}>
            Payments →
          </Link>
          <Link href="/control/invoices" className={ui.btnPrimary}>
            View invoices
          </Link>
        </div>
      </div>

      <p className={ui.summaryLine}>
        Money in, money out and what is still owed in{" "}
        <strong>{context.workspace.name}</strong>
        {invoiceCountByCurrency.size > 1
          ? ` · headline figures in ${headline}`
          : ""}
      </p>

      <div className={ui.bigFigures}>
        <div>
          <p className={ui.bigFigureLabel}>Collected · this month</p>
          <p className={ui.bigFigureValue}>
            {formatMoney(head.collectedMonth, headline)}
          </p>
          <p className={ui.bigFigureSub}>
            Payments received in {monthLabel(currentMonth)}
          </p>
        </div>
        <div>
          <p className={ui.bigFigureLabel}>Waiting to be paid</p>
          <p className={ui.bigFigureValue}>
            {formatMoney(head.outstanding, headline)}
          </p>
          <p className={ui.bigFigureSub}>
            Sent + overdue balances still to collect
            {otherOutstandingNote ? ` · ${otherOutstandingNote}` : ""}
          </p>
        </div>
        <div>
          <p className={ui.bigFigureLabel}>Expenses · this month</p>
          <p className={ui.bigFigureValue}>
            {formatMoney(head.expensesMonth, headline)}
          </p>
          <p className={ui.bigFigureSub}>
            {expensesLive
              ? `Recorded expenses in ${monthLabel(currentMonth)}${otherExpensesNote ? ` · ${otherExpensesNote}` : ""}`
              : "Expenses arrive with the Finance migration — showing 0 for now"}
          </p>
        </div>
      </div>

      <p className={ui.summaryLine}>
        Collected all time{" "}
        <strong>{formatMoney(head.collectedAll, headline)}</strong> (
        {paidInvoiceCount} paid invoice{paidInvoiceCount === 1 ? "" : "s"}
        {othersNote(figures, headline, (f) => f.collectedAll)
          ? ` · ${othersNote(figures, headline, (f) => f.collectedAll)}`
          : ""}
        ) · Invoiced in total{" "}
        <strong>{formatMoney(head.invoicedTotal, headline)}</strong> · Overdue{" "}
        <strong>{formatMoney(head.overdueAmount, headline)}</strong> (
        {head.overdueCount} invoice{head.overdueCount === 1 ? "" : "s"} past
        their due date
        {othersNote(figures, headline, (f) => f.overdueCount, true)
          ? ` · ${othersNote(figures, headline, (f) => f.overdueCount, true)} overdue`
          : ""}
        ) · Net this month <strong>{formatMoney(netMonth, headline)}</strong>{" "}
        (
        {head.expensesMonth > 0
          ? `collected minus expenses, ${headline} only`
          : otherExpensesNote
            ? `collected only — this month's expenses are in another currency and are not netted`
            : `collected minus expenses, ${headline} only`}
        )
      </p>

      <p className={ui.subtitle} style={{ margin: 0 }}>
        <strong style={{ color: "var(--tc-text)" }}>Collected</strong> is money
        actually received — payments recorded against invoices.{" "}
        <strong style={{ color: "var(--tc-text)" }}>Invoiced</strong> is money
        billed on issued invoices; it only becomes income once it is collected.
        Outstanding above is invoiced money still waiting to arrive.
      </p>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Cash flow · last 6 months</h2>
        <p className={ui.panelHint}>
          Payments received vs expenses recorded, in {headline}.
          {!expensesLive &&
            " Expenses show as 0 until the Finance migration runs."}
        </p>
        <div className={ui.dbWrap}>
        <table className={ui.dbTable}>
          <colgroup>
            <col style={{ minWidth: 130 }} />
            <col style={{ minWidth: 220 }} />
            <col style={{ minWidth: 220 }} />
            <col style={{ minWidth: 130 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <span className={ui.dbTh}>
                  <CalendarDays size={13} /> Month
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Wallet size={13} /> Collected
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Receipt size={13} /> Expenses
                </span>
              </th>
              <th style={{ textAlign: "right" }}>
                <span className={ui.dbTh}>
                  <Scale size={13} /> Net
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cashFlow.map((row) => (
              <tr key={row.key}>
                <td className={ui.cellStrong}>{monthLabel(row.key)}</td>
                <td>
                  <span className={ui.mono}>
                    {formatMoney(row.collected, headline)}
                  </span>
                  <div
                    className={ui.progressTrack}
                    style={{ width: 140, marginTop: 6 }}
                  >
                    <div
                      className={ui.progressFill}
                      style={{
                        width: `${Math.round((row.collected / barMax) * 100)}%`,
                      }}
                    />
                  </div>
                </td>
                <td>
                  <span className={ui.mono}>
                    {formatMoney(row.spent, headline)}
                  </span>
                  <div
                    className={ui.progressTrack}
                    style={{ width: 140, marginTop: 6 }}
                  >
                    <div
                      style={{
                        height: "100%",
                        borderRadius: 999,
                        background: "rgba(248, 113, 113, 0.6)",
                        width: `${Math.round((row.spent / barMax) * 100)}%`,
                      }}
                    />
                  </div>
                </td>
                <td
                  className={`${ui.mono} ${ui.cellStrong}`}
                  style={{
                    textAlign: "right",
                    color: row.net < 0 ? "#B42318" : undefined,
                  }}
                >
                  {formatMoney(row.net, headline)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      <div className={ui.grid2}>
        <section className={ui.plainSection}>
          <h2 className={ui.plainSectionTitle}>Recent payments</h2>
          <p className={ui.panelHint}>The latest money recorded as received.</p>
          {recentPayments.length === 0 ? (
            <p className={ui.cellMuted}>No payments recorded yet.</p>
          ) : (
            recentPayments.map((payment) => {
              const invoice = invoiceById.get(payment.invoice_id);
              if (!invoice) return null;
              return (
                <div key={payment.id} className={ui.listRow}>
                  <div>
                    <Link
                      href={`/control/invoices/${invoice.id}`}
                      style={{ color: "#B42318", fontWeight: 600, fontSize: 13 }}
                    >
                      {invoice.number}
                    </Link>
                    <div className={ui.cellMuted}>
                      {clientName(invoice)} ·{" "}
                      {new Date(payment.paid_at).toLocaleDateString()}
                    </div>
                  </div>
                  <span className={`${ui.mono} ${ui.cellStrong}`}>
                    {formatMoney(payment.amount_cents, invoice.currency)}
                  </span>
                </div>
              );
            })
          )}
          <div style={{ marginTop: 14 }}>
            <Link href="/control/finance/payments" className={ui.btnGhost}>
              All payments →
            </Link>
          </div>
        </section>

        <section className={ui.plainSection}>
          <h2 className={ui.plainSectionTitle}>Outstanding invoices</h2>
          <p className={ui.panelHint}>
            Largest unpaid balances in {headline}.
            {otherOutstandingNote
              ? ` ${otherOutstandingNote} outstanding in other currencies.`
              : ""}
          </p>
          {outstandingInvoices.length === 0 ? (
            <p className={ui.cellMuted}>
              Nothing outstanding — every sent invoice is settled.
            </p>
          ) : (
            outstandingInvoices.map((invoice) => {
              const totals = totalsByInvoice.get(invoice.id);
              const isOverdue =
                invoice.due_date !== null && invoice.due_date < today;
              return (
                <div key={invoice.id} className={ui.listRow}>
                  <div>
                    <Link
                      href={`/control/invoices/${invoice.id}`}
                      style={{ color: "#B42318", fontWeight: 600, fontSize: 13 }}
                    >
                      {invoice.number}
                    </Link>
                    <div className={ui.cellMuted}>
                      {clientName(invoice)} · due {invoice.due_date ?? "—"}
                      {isOverdue ? " · overdue" : ""}
                    </div>
                  </div>
                  <span
                    className={`${ui.mono} ${ui.cellStrong}`}
                    style={isOverdue ? { color: "#B42318" } : undefined}
                  >
                    {totals
                      ? formatMoney(Math.max(totals.balanceCents, 0), headline)
                      : "—"}
                  </span>
                </div>
              );
            })
          )}
          <div style={{ marginTop: 14 }}>
            <Link
              href="/control/invoices?status=sent"
              className={ui.btnGhost}
            >
              Open invoices →
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
