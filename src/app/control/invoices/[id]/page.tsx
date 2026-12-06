import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  centsToDollars,
  computeInvoiceTotals,
  formatMoney,
} from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type {
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Payment,
  Product,
} from "@/types/control/invoicing";
import CrmHeader from "../../crm/crm-header";
import {
  addInvoiceItem,
  recordPayment,
  removeInvoiceItem,
  setInvoiceStatus,
  updateInvoiceDetails,
} from "../actions";
import styles from "../../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type InvoiceRow = Invoice & {
  companies: { id: string; name: string } | null;
  contacts: { id: string; first_name: string; last_name: string | null } | null;
};

const STATUS_ACTIONS: Record<InvoiceStatus, { status: InvoiceStatus; label: string }[]> = {
  draft: [
    { status: "sent", label: "Mark sent" },
    { status: "void", label: "Void" },
  ],
  sent: [
    { status: "paid", label: "Mark paid" },
    { status: "overdue", label: "Mark overdue" },
    { status: "draft", label: "Back to draft" },
    { status: "void", label: "Void" },
  ],
  overdue: [
    { status: "paid", label: "Mark paid" },
    { status: "draft", label: "Back to draft" },
    { status: "void", label: "Void" },
  ],
  paid: [{ status: "void", label: "Void" }],
  void: [{ status: "draft", label: "Back to draft" }],
};

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: invoiceData } = await supabase
    .from("invoices")
    .select("*, companies(id, name), contacts(id, first_name, last_name)")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!invoiceData) notFound();
  const invoice = invoiceData as InvoiceRow;

  const [
    { data: itemsData },
    { data: paymentsData },
    { data: productsData },
    { data: companies },
    { data: contacts },
  ] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("*")
      .eq("invoice_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("created_at"),
    supabase
      .from("payments")
      .select("*")
      .eq("invoice_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("paid_at", { ascending: false }),
    supabase
      .from("products")
      .select("*")
      .eq("workspace_id", context.workspace.id)
      .eq("is_active", true)
      .order("name"),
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

  const items = (itemsData ?? []) as InvoiceItem[];
  const payments = (paymentsData ?? []) as Payment[];
  const products = (productsData ?? []) as Product[];

  const paidCents = payments.reduce((sum, payment) => sum + payment.amount_cents, 0);
  const totals = computeInvoiceTotals(items, Number(invoice.tax_rate), paidCents);
  const clientName =
    invoice.companies?.name ??
    (invoice.contacts ? contactName(invoice.contacts) : "No client linked");
  const publicPath = `/i/${invoice.id}`;

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Billing / Invoice"
        title={invoice.number}
        subtitle={`${clientName} · ${invoice.status}`}
      />

      {query.error && (
        <div className={styles.notice}>
          Something went wrong with that change. Please check the fields and try again.
        </div>
      )}

      <div className={styles.twoCol}>
        <div>
          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Details</h2>
            <form action={updateInvoiceDetails}>
              <input type="hidden" name="id" value={invoice.id} />
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  Company
                  <select className={styles.select} name="company_id" defaultValue={invoice.company_id ?? ""}>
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
                  <select className={styles.select} name="contact_id" defaultValue={invoice.contact_id ?? ""}>
                    <option value="">No contact</option>
                    {(contacts ?? []).map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  Issue date
                  <input className={styles.input} name="issue_date" type="date" defaultValue={invoice.issue_date} />
                </label>
                <label className={styles.field}>
                  Due date
                  <input className={styles.input} name="due_date" type="date" defaultValue={invoice.due_date ?? ""} />
                </label>
                <label className={styles.field}>
                  Tax rate %
                  <input
                    className={styles.input}
                    name="tax_rate"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={invoice.tax_rate}
                  />
                </label>
              </div>
              <label className={styles.field} style={{ marginBottom: 12 }}>
                Notes
                <textarea className={styles.textarea} name="notes" defaultValue={invoice.notes ?? ""} />
              </label>
              <button type="submit" className={styles.button}>
                Save details
              </button>
            </form>
          </section>

          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Line items</h2>
            {items.length === 0 ? (
              <p className={styles.muted}>No line items yet. Add the first one below.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Qty</th>
                      <th>Unit price</th>
                      <th>Amount</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.description}</td>
                        <td>{Number(item.quantity)}</td>
                        <td>{formatMoney(item.unit_price_cents, invoice.currency)}</td>
                        <td>
                          {formatMoney(
                            Math.round(Number(item.quantity) * item.unit_price_cents),
                            invoice.currency
                          )}
                        </td>
                        <td>
                          <form action={removeInvoiceItem}>
                            <input type="hidden" name="invoice_id" value={invoice.id} />
                            <input type="hidden" name="item_id" value={item.id} />
                            <button type="submit" className={styles.buttonSecondary}>
                              Remove
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <form action={addInvoiceItem} style={{ marginTop: 16 }}>
              <input type="hidden" name="invoice_id" value={invoice.id} />
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  Product (fills price)
                  <select className={styles.select} name="product_id" defaultValue="">
                    <option value="">Custom item</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} — {formatMoney(product.price_cents, product.currency)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  Description
                  <input className={styles.input} name="description" placeholder="Defaults to product name" />
                </label>
                <label className={styles.field}>
                  Qty
                  <input className={styles.input} name="quantity" type="number" step="0.01" min="0" defaultValue="1" />
                </label>
                <label className={styles.field}>
                  Unit price (USD)
                  <input className={styles.input} name="unit_price" type="number" step="0.01" min="0" placeholder="From product" />
                </label>
              </div>
              <button type="submit" className={styles.buttonSecondary}>
                Add item
              </button>
            </form>

            <div style={{ marginTop: 20, maxWidth: 320, marginLeft: "auto" }}>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "6px 0" }}>
                <span className={styles.muted}>Subtotal</span>
                <span>{formatMoney(totals.subtotalCents, invoice.currency)}</span>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "6px 0" }}>
                <span className={styles.muted}>Tax ({Number(invoice.tax_rate)}%)</span>
                <span>{formatMoney(totals.taxCents, invoice.currency)}</span>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "6px 0", fontWeight: 700 }}>
                <span>Total</span>
                <span>{formatMoney(totals.totalCents, invoice.currency)}</span>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "6px 0" }}>
                <span className={styles.muted}>Paid</span>
                <span>{formatMoney(totals.paidCents, invoice.currency)}</span>
              </p>
              <p style={{ display: "flex", justifyContent: "space-between", margin: "6px 0", fontWeight: 700 }}>
                <span>Balance due</span>
                <span>{formatMoney(Math.max(totals.balanceCents, 0), invoice.currency)}</span>
              </p>
            </div>
          </section>
        </div>

        <div>
          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>
              Status <span className={styles.badge}>{invoice.status}</span>
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {STATUS_ACTIONS[invoice.status].map((action) => (
                <form key={action.status} action={setInvoiceStatus}>
                  <input type="hidden" name="id" value={invoice.id} />
                  <input type="hidden" name="status" value={action.status} />
                  <button type="submit" className={styles.buttonSecondary}>
                    {action.label}
                  </button>
                </form>
              ))}
            </div>

            <h3 style={{ marginBottom: 6 }}>Public link</h3>
            <p className={styles.muted} style={{ marginTop: 0 }}>
              Anyone with this link can view a read-only copy of this invoice.
            </p>
            <input
              className={styles.input}
              readOnly
              value={publicPath}
              style={{ width: "100%" }}
            />
          </section>

          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Payments</h2>
            {payments.length === 0 ? (
              <p className={styles.muted}>No payments recorded yet.</p>
            ) : (
              <div className={styles.timeline}>
                {payments.map((payment) => (
                  <div key={payment.id} className={styles.timelineItem}>
                    <strong>
                      {formatMoney(payment.amount_cents, invoice.currency)}{" "}
                      <span className={styles.badge}>{payment.method}</span>
                    </strong>
                    <span>{new Date(payment.paid_at).toLocaleString()}</span>
                    {payment.reference && <p>Ref: {payment.reference}</p>}
                  </div>
                ))}
              </div>
            )}

            <form action={recordPayment} style={{ marginTop: 18 }}>
              <input type="hidden" name="invoice_id" value={invoice.id} />
              <div className={styles.formGrid} style={{ gridTemplateColumns: "1fr" }}>
                <label className={styles.field}>
                  Amount (USD)
                  <input
                    className={styles.input}
                    name="amount"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={
                      totals.balanceCents > 0 ? centsToDollars(totals.balanceCents) : ""
                    }
                    required
                  />
                </label>
                <label className={styles.field}>
                  Method
                  <select className={styles.select} name="method" defaultValue="manual">
                    <option value="manual">Manual</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank transfer</option>
                    <option value="cash">Cash</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className={styles.field}>
                  Reference
                  <input className={styles.input} name="reference" placeholder="Transaction ID, cheque no..." />
                </label>
              </div>
              <button type="submit" className={styles.button}>
                Record payment
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
