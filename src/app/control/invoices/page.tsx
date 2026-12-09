import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  INVOICE_STATUSES,
  type Invoice,
  type InvoiceStatus,
  type InvoiceTotals,
} from "@/types/control/invoicing";
import { createInvoice } from "./actions";
import SubmitButton from "../ui/submit-button";
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CircleDot,
  CreditCard,
  Hash,
  Receipt,
  Scale,
  Wallet,
} from "lucide-react";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type InvoiceRow = Invoice & {
  companies: { name: string } | null;
  contacts: { first_name: string; last_name: string | null } | null;
};

function invoiceStatusBadgeClass(status: InvoiceStatus): string {
  switch (status) {
    case "sent":
      return `${ui.badge} ${ui.badgePurple}`;
    case "paid":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "overdue":
      return `${ui.badge} ${ui.badgeRed}`;
    default:
      return ui.badge;
  }
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  let query = supabase
    .from("invoices")
    .select("*, companies(name), contacts(first_name, last_name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (
    params.status &&
    (INVOICE_STATUSES as readonly string[]).includes(params.status)
  ) {
    query = query.eq("status", params.status);
  }

  const { data, error } = await query;
  const invoices = (data ?? []) as InvoiceRow[];

  // Totals per invoice: one items query + one payments query, grouped in memory.
  const [{ data: itemRows }, { data: paymentRows }] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("invoice_id, quantity, unit_price_cents")
      .eq("workspace_id", context.workspace.id),
    supabase
      .from("payments")
      .select("invoice_id, amount_cents")
      .eq("workspace_id", context.workspace.id),
  ]);

  const itemsByInvoice = new Map<string, { quantity: number; unit_price_cents: number }[]>();
  for (const row of itemRows ?? []) {
    const list = itemsByInvoice.get(row.invoice_id) ?? [];
    list.push({
      quantity: Number(row.quantity),
      unit_price_cents: row.unit_price_cents,
    });
    itemsByInvoice.set(row.invoice_id, list);
  }

  const paidByInvoice = new Map<string, number>();
  for (const row of paymentRows ?? []) {
    paidByInvoice.set(
      row.invoice_id,
      (paidByInvoice.get(row.invoice_id) ?? 0) + row.amount_cents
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

  // Summary strip is computed across every invoice in the workspace,
  // independent of the status filter above.
  const { data: allInvoices } = await supabase
    .from("invoices")
    .select("id, status, tax_rate")
    .eq("workspace_id", context.workspace.id)
    .limit(500);

  let totalOutstandingCents = 0;
  for (const invoice of allInvoices ?? []) {
    if (invoice.status !== "sent" && invoice.status !== "overdue") continue;
    const totals = computeInvoiceTotals(
      itemsByInvoice.get(invoice.id) ?? [],
      Number(invoice.tax_rate),
      paidByInvoice.get(invoice.id) ?? 0
    );
    totalOutstandingCents += Math.max(totals.balanceCents, 0);
  }
  const totalPaidCents = (paymentRows ?? []).reduce(
    (sum, row) => sum + row.amount_cents,
    0
  );

  const [{ data: companies }, { data: contacts }, { data: projects }] =
    await Promise.all([
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name"),
      supabase
        .from("contacts")
        .select("id, first_name, last_name")
        .eq("workspace_id", context.workspace.id)
        .order("first_name"),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name"),
    ]);

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Receipt size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Invoices</h1>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/products" className={ui.btnGhost}>
            Manage products →
          </Link>
          <a href="#create-invoice" className={ui.btnPrimary}>
            New invoice
          </a>
        </div>
      </div>

      {error && (
        <div className={ui.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then reload
          this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          Something went wrong creating that invoice. Please check the fields and try again.
        </div>
      )}

      <p className={ui.summaryLine}>
        <strong>{invoices.length}</strong> invoice
        {invoices.length === 1 ? "" : "s"} in {context.workspace.name} ·
        Outstanding <strong>{formatMoney(totalOutstandingCents)}</strong>{" "}
        (sent + overdue balances still to collect) · Collected{" "}
        <strong>{formatMoney(totalPaidCents)}</strong> (payments recorded
        across all invoices)
      </p>

      <div>
        <form method="get" className={ui.toolbar}>
          <select className={ui.quietSelect} name="status" defaultValue={params.status ?? ""}>
            <option value="">All statuses</option>
            {INVOICE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <button type="submit" className={ui.btnQuiet}>
            Filter
          </button>
        </form>

        <div style={{ height: 10 }} />

        {invoices.length === 0 && !error ? (
          <div className={ui.emptyPlain}>
            <p className={ui.emptyPlainTitle}>No invoices here yet</p>
            <p className={ui.emptyPlainText}>
              Create a draft below — add line items, send it, and share the public link with your client.
            </p>
          </div>
        ) : (
          <div className={ui.dbWrap}>
            <table className={ui.dbTable}>
              <colgroup>
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 180 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={ui.dbTh}>
                      <Hash size={13} /> Number
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <Building2 size={13} /> Client
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <CircleDot size={13} /> Status
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <CalendarDays size={13} /> Issued
                    </span>
                  </th>
                  <th>
                    <span className={ui.dbTh}>
                      <CalendarClock size={13} /> Due
                    </span>
                  </th>
                  <th style={{ textAlign: "right" }}>
                    <span className={ui.dbTh}>
                      <Wallet size={13} /> Total
                    </span>
                  </th>
                  <th style={{ textAlign: "right" }}>
                    <span className={ui.dbTh}>
                      <CreditCard size={13} /> Paid
                    </span>
                  </th>
                  <th style={{ textAlign: "right" }}>
                    <span className={ui.dbTh}>
                      <Scale size={13} /> Balance
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => {
                  const totals = totalsByInvoice.get(invoice.id);
                  return (
                    <tr key={invoice.id}>
                      <td>
                        <Link href={`/control/invoices/${invoice.id}`}>
                          {invoice.number}
                        </Link>
                      </td>
                      <td>
                        {invoice.companies?.name ??
                          (invoice.contacts ? contactName(invoice.contacts) : "—")}
                      </td>
                      <td>
                        <span className={invoiceStatusBadgeClass(invoice.status)}>{invoice.status}</span>
                      </td>
                      <td className={ui.cellMuted}>{invoice.issue_date}</td>
                      <td className={ui.cellMuted}>{invoice.due_date ?? "—"}</td>
                      <td className={`${ui.mono} ${ui.cellStrong}`} style={{ textAlign: "right" }}>
                        {totals ? formatMoney(totals.totalCents, invoice.currency) : "—"}
                      </td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {totals ? formatMoney(totals.paidCents, invoice.currency) : "—"}
                      </td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {totals
                          ? formatMoney(Math.max(totals.balanceCents, 0), invoice.currency)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={8} style={{ padding: 0, borderBottom: "none" }}>
                    <a href="#create-invoice" className={ui.ghostRow}>
                      New invoice
                    </a>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <section
        className={ui.plainSection}
        id="create-invoice"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={ui.plainSectionTitle}>Create an invoice</h2>
        <p className={ui.panelHint}>
          Starts as a draft — add line items on the next screen.
        </p>
        <form action={createInvoice} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Company</span>
              <select className={ui.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Contact</span>
              <select className={ui.select} name="contact_id" defaultValue="">
                <option value="">No contact</option>
                {(contacts ?? []).map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactName(contact)}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Project</span>
              <select className={ui.select} name="project_id" defaultValue="">
                <option value="">No project</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Due date</span>
              <input className={ui.input} name="due_date" type="date" />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Tax rate %</span>
              <input className={ui.input} name="tax_rate" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className={ui.field}>
            <span className={ui.label}>Notes</span>
            <textarea className={ui.textarea} name="notes" placeholder="Payment terms, thank-you note..." />
          </label>
          <div>
            <SubmitButton label="Create draft invoice" />
          </div>
        </form>
      </section>
    </main>
  );
}
