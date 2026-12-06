import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  INVOICE_STATUSES,
  type Invoice,
  type InvoiceTotals,
} from "@/types/control/invoicing";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { createInvoice } from "./actions";
import styles from "../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type InvoiceRow = Invoice & {
  companies: { name: string } | null;
  contacts: { first_name: string; last_name: string | null } | null;
};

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

  const [{ data: companies }, { data: contacts }] = await Promise.all([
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
  ]);

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Billing"
        title="Invoices"
        subtitle={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong creating that invoice. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar} style={{ marginBottom: 0 }}>
          <div>
            <div className={styles.muted}>Outstanding (sent + overdue)</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {formatMoney(totalOutstandingCents)}
            </div>
          </div>
          <div>
            <div className={styles.muted}>Collected</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {formatMoney(totalPaidCents)}
            </div>
          </div>
          <Link href="/control/products" className={styles.muted} style={{ marginLeft: "auto" }}>
            Manage products →
          </Link>
        </div>
      </section>

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <select className={styles.select} name="status" defaultValue={params.status ?? ""}>
            <option value="">All statuses</option>
            {INVOICE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.buttonSecondary}>
            Filter
          </button>
        </form>

        {invoices.length === 0 && !error ? (
          <div className={styles.empty}>
            No invoices here yet. Create a draft below — add line items, send it, and share the public link with your client.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Client</th>
                  <th>Issued</th>
                  <th>Due</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Status</th>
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
                      <td>{invoice.issue_date}</td>
                      <td>{invoice.due_date ?? "—"}</td>
                      <td>{totals ? formatMoney(totals.totalCents, invoice.currency) : "—"}</td>
                      <td>{totals ? formatMoney(totals.paidCents, invoice.currency) : "—"}</td>
                      <td>
                        <span className={styles.badge}>{invoice.status}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Create an invoice</h2>
        <form action={createInvoice}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Company
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Contact
              <select className={styles.select} name="contact_id" defaultValue="">
                <option value="">No contact</option>
                {(contacts ?? []).map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactName(contact)}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Due date
              <input className={styles.input} name="due_date" type="date" />
            </label>
            <label className={styles.field}>
              Tax rate %
              <input className={styles.input} name="tax_rate" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className={styles.field} style={{ marginBottom: 12 }}>
            Notes
            <textarea className={styles.textarea} name="notes" placeholder="Payment terms, thank-you note..." />
          </label>
          <button type="submit" className={styles.button}>
            Create draft invoice
          </button>
        </form>
      </section>
    </main>
  );
}
