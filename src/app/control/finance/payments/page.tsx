import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import { recordPaymentGlobal } from "./actions";
import {
  Building2,
  CalendarDays,
  CreditCard,
  Hash,
  Receipt,
  User,
  Wallet,
} from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Same method list as the invoice detail page's record-payment form.
const PAYMENT_METHODS = ["manual", "card", "bank", "cash", "other"];

type PaymentRow = {
  id: string;
  invoice_id: string;
  amount_cents: number;
  method: string;
  reference: string | null;
  paid_at: string;
  created_by: string;
  invoices: {
    number: string;
    currency: string;
    companies: { name: string } | null;
    contacts: { first_name: string; last_name: string | null } | null;
  } | null;
};

type StatPayment = {
  amount_cents: number;
  paid_at: string;
  invoices: { currency: string } | null;
};

function methodBadgeClass(method: string): string {
  switch (method) {
    case "card":
      return `${ui.badge} ${ui.badgePurple}`;
    case "bank":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "cash":
      return `${ui.badge} ${ui.badgeAmber}`;
    default:
      return ui.badge;
  }
}

function nextDayIso(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    method?: string;
    from?: string;
    to?: string;
    error?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const methodFilter =
    params.method && PAYMENT_METHODS.includes(params.method)
      ? params.method
      : null;
  const fromFilter =
    params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? params.from : null;
  const toFilter =
    params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to) ? params.to : null;

  let query = supabase
    .from("payments")
    .select(
      "id, invoice_id, amount_cents, method, reference, paid_at, created_by, invoices(number, currency, companies(name), contacts(first_name, last_name))"
    )
    .eq("workspace_id", context.workspace.id)
    .order("paid_at", { ascending: false })
    .limit(300);

  if (methodFilter) query = query.eq("method", methodFilter);
  if (fromFilter) query = query.gte("paid_at", `${fromFilter}T00:00:00.000Z`);
  if (toFilter) query = query.lt("paid_at", nextDayIso(toFilter));

  const { data: paymentData, error } = await query;
  const payments = (paymentData ?? []) as unknown as PaymentRow[];

  // Stats are computed across every payment in the workspace (unfiltered),
  // grouped by the currency of the invoice each payment belongs to.
  const { data: statData } = await supabase
    .from("payments")
    .select("amount_cents, paid_at, invoices(currency)")
    .eq("workspace_id", context.workspace.id)
    .limit(1000);
  const statPayments = (statData ?? []) as unknown as StatPayment[];

  const currentMonth = new Date().toISOString().slice(0, 7);
  type CurrencyStat = { total: number; month: number; count: number };
  const statsByCurrency = new Map<string, CurrencyStat>();
  for (const payment of statPayments) {
    const currency = payment.invoices?.currency ?? "EUR";
    const stat = statsByCurrency.get(currency) ?? {
      total: 0,
      month: 0,
      count: 0,
    };
    stat.total += payment.amount_cents;
    stat.count += 1;
    if (payment.paid_at.slice(0, 7) === currentMonth) {
      stat.month += payment.amount_cents;
    }
    statsByCurrency.set(currency, stat);
  }
  let headline = "EUR";
  let headlineStat: CurrencyStat = { total: 0, month: 0, count: 0 };
  for (const [currency, stat] of statsByCurrency) {
    if (
      stat.count > headlineStat.count ||
      (stat.count === headlineStat.count && stat.total > headlineStat.total)
    ) {
      headline = currency;
      headlineStat = stat;
    }
  }
  const otherStatsNote = (() => {
    const parts: string[] = [];
    for (const [currency, stat] of statsByCurrency) {
      if (currency !== headline && stat.total > 0) {
        parts.push(`${formatMoney(stat.total, currency)} in ${currency}`);
      }
    }
    return parts.length > 0 ? `Plus ${parts.join(" · ")}` : null;
  })();

  // Who recorded each payment (profiles carry display names).
  const recorderIds = Array.from(
    new Set(payments.map((payment) => payment.created_by).filter(Boolean))
  );
  const { data: profiles } =
    recorderIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", recorderIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map(
    (profiles ?? []).map((profile) => [profile.id, profile.full_name])
  );

  // Invoices that can still take a payment (balance > 0), for the
  // record-payment panel.
  const [{ data: openInvoiceData }, { data: itemRows }, { data: allPayments }] =
    await Promise.all([
      supabase
        .from("invoices")
        .select("*, companies(name), contacts(first_name, last_name)")
        .eq("workspace_id", context.workspace.id)
        .neq("status", "void")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("invoice_items")
        .select("invoice_id, quantity, unit_price_cents")
        .eq("workspace_id", context.workspace.id),
      supabase
        .from("payments")
        .select("invoice_id, amount_cents")
        .eq("workspace_id", context.workspace.id),
    ]);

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
  for (const row of allPayments ?? []) {
    paidByInvoice.set(
      row.invoice_id,
      (paidByInvoice.get(row.invoice_id) ?? 0) + row.amount_cents
    );
  }

  type OpenInvoice = {
    id: string;
    number: string;
    currency: string;
    client: string;
    balanceCents: number;
  };
  const openInvoices: OpenInvoice[] = [];
  for (const invoice of (openInvoiceData ?? []) as unknown as {
    id: string;
    number: string;
    currency: string;
    tax_rate: number;
    companies: { name: string } | null;
    contacts: { first_name: string; last_name: string | null } | null;
  }[]) {
    const totals = computeInvoiceTotals(
      itemsByInvoice.get(invoice.id) ?? [],
      Number(invoice.tax_rate),
      paidByInvoice.get(invoice.id) ?? 0
    );
    if (totals.balanceCents > 0) {
      openInvoices.push({
        id: invoice.id,
        number: invoice.number,
        currency: invoice.currency,
        client:
          invoice.companies?.name ??
          (invoice.contacts ? contactName(invoice.contacts) : "No client"),
        balanceCents: totals.balanceCents,
      });
    }
  }

  const hasFilters = Boolean(methodFilter || fromFilter || toFilter);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <CreditCard size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Payments</h1>
        </div>
        <div className={ui.headerActions}>
          <a href="#record-payment" className={ui.btnPrimary}>
            Record a payment
          </a>
        </div>
      </div>

      {error && (
        <div className={ui.notice}>
          Payments could not be loaded. If the invoicing migration has not run
          yet, run it from supabase/migrations in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          That payment could not be recorded. Check the invoice and amount,
          then try again.
        </div>
      )}

      <p className={ui.summaryLine}>
        Collected{" "}
        <strong>{formatMoney(headlineStat.total, headline)}</strong> all time
        {otherStatsNote ? ` · ${otherStatsNote}` : ""} ·{" "}
        <strong>{formatMoney(headlineStat.month, headline)}</strong> this
        month · <strong>{headlineStat.count}</strong> payment
        {headlineStat.count === 1 ? "" : "s"} in {headline} · average{" "}
        <strong>
          {headlineStat.count > 0
            ? formatMoney(
                Math.round(headlineStat.total / headlineStat.count),
                headline
              )
            : formatMoney(0, headline)}
        </strong>
        . Every payment recorded against invoices in{" "}
        {context.workspace.name} — online payment processing is not
        connected, so these are payments your team records manually.
      </p>

      <div>
        <form method="get" className={ui.toolbar}>
          <select
            className={ui.quietSelect}
            name="method"
            defaultValue={methodFilter ?? ""}
          >
            <option value="">All methods</option>
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </select>
          <input
            className={ui.quietInput}
            name="from"
            type="date"
            defaultValue={fromFilter ?? ""}
            aria-label="From date"
          />
          <input
            className={ui.quietInput}
            name="to"
            type="date"
            defaultValue={toFilter ?? ""}
            aria-label="To date"
          />
          <button type="submit" className={ui.btnQuiet}>
            Filter
          </button>
          {hasFilters && (
            <Link href="/control/finance/payments" className={ui.btnQuiet}>
              Clear
            </Link>
          )}
        </form>

        <div style={{ height: 10 }} />

        {payments.length === 0 && !error ? (
          <div className={ui.emptyPlain}>
            <p className={ui.emptyPlainTitle}>No payments here yet</p>
            <p className={ui.emptyPlainText}>
              {hasFilters
                ? "No payments match these filters. Clear them to see everything."
                : "Record the first payment with the form below — it will also settle the invoice if the balance reaches zero."}
            </p>
          </div>
        ) : (
          <div className={ui.dbWrap}>
            <table className={ui.dbTable}>
              <colgroup>
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 160 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 140 }} />
                <col style={{ minWidth: 130 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={ui.dbTh}>
                      <CalendarDays size={13} /> Date
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <Receipt size={13} /> Invoice
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <Building2 size={13} /> Client
                    </span>
                  </th>
                  <th style={{ textAlign: "right" }}>
                    <span className={ui.dbTh}>
                      <Wallet size={13} /> Amount
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <CreditCard size={13} /> Method
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <Hash size={13} /> Reference
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <User size={13} /> Recorded by
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
              {payments.map((payment) => {
                const invoice = payment.invoices;
                const client = invoice
                  ? (invoice.companies?.name ??
                    (invoice.contacts
                      ? contactName(invoice.contacts)
                      : "—"))
                  : "—";
                return (
                  <tr key={payment.id}>
                    <td className={ui.cellMuted}>
                      {new Date(payment.paid_at).toLocaleDateString()}
                    </td>
                    <td>
                      {invoice ? (
                        <Link href={`/control/invoices/${payment.invoice_id}`}>
                          {invoice.number}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{client}</td>
                    <td
                      className={`${ui.mono} ${ui.cellStrong}`}
                      style={{ textAlign: "right" }}
                    >
                      {invoice
                        ? formatMoney(payment.amount_cents, invoice.currency)
                        : formatMoney(payment.amount_cents)}
                    </td>
                    <td>
                      <span className={methodBadgeClass(payment.method)}>
                        {payment.method}
                      </span>
                    </td>
                    <td className={ui.cellMuted}>{payment.reference ?? "—"}</td>
                    <td className={ui.cellMuted}>
                      {payment.created_by === context.userId
                        ? "You"
                        : (nameById.get(payment.created_by) ?? "Team member")}
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <section
        className={ui.plainSection}
        id="record-payment"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={ui.plainSectionTitle}>Record a payment</h2>
        <p className={ui.panelHint}>
          Pick an invoice with an open balance. When a payment brings the
          balance to zero, a sent or overdue invoice is marked paid —
          partial payments leave its status unchanged.
        </p>
        {openInvoices.length === 0 ? (
          <p className={ui.cellMuted}>
            No invoices with an outstanding balance right now.
          </p>
        ) : (
          <form action={recordPaymentGlobal} className={ui.form}>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Invoice</span>
                <select className={ui.select} name="invoice_id" required>
                  {openInvoices.map((invoice) => (
                    <option key={invoice.id} value={invoice.id}>
                      {invoice.number} — {invoice.client} — balance{" "}
                      {formatMoney(invoice.balanceCents, invoice.currency)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Amount</span>
                <input
                  className={ui.input}
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="0.00"
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Method</span>
                <select className={ui.select} name="method" defaultValue="manual">
                  <option value="manual">Manual</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank transfer</option>
                  <option value="cash">Cash</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Payment date</span>
                <input
                  className={ui.input}
                  name="paid_at"
                  type="date"
                  defaultValue={today}
                />
              </label>
            </div>
            <label className={ui.field}>
              <span className={ui.label}>Reference</span>
              <input
                className={ui.input}
                name="reference"
                placeholder="Transaction ID, cheque no..."
              />
            </label>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Record payment
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
