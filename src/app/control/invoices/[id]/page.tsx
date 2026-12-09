import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  centsToDollars,
  computeInvoiceTotals,
  effectiveInvoiceStatus,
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
import {
  addInvoiceItem,
  recordPayment,
  removeInvoiceItem,
  setInvoiceStatus,
  updateInvoiceDetails,
} from "../actions";
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CircleDot,
  Folder,
  Globe,
  Receipt,
} from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type InvoiceRow = Invoice & {
  // Arrives with the Finance migration; absent (undefined) before it runs.
  project_id?: string | null;
  companies: { id: string; name: string } | null;
  contacts: { id: string; first_name: string; last_name: string | null } | null;
};

// Actions are keyed by the EFFECTIVE status (derived from the
// money — see effectiveInvoiceStatus), not the stored flag. There
// is deliberately no "Mark paid": under the one rule an invoice
// only reads paid once recorded payments settle its balance, so
// no button can set the displayed status to paid. The transitions
// that still make sense write the stored flag via setInvoiceStatus
// exactly as before (send, reopen to draft, void, flag overdue).
const STATUS_ACTIONS: Record<InvoiceStatus, { status: InvoiceStatus; label: string }[]> = {
  draft: [
    { status: "sent", label: "Mark sent" },
    { status: "void", label: "Void" },
  ],
  sent: [
    { status: "overdue", label: "Mark overdue" },
    { status: "draft", label: "Back to draft" },
    { status: "void", label: "Void" },
  ],
  overdue: [
    { status: "draft", label: "Back to draft" },
    { status: "void", label: "Void" },
  ],
  paid: [{ status: "void", label: "Void" }],
  void: [{ status: "draft", label: "Back to draft" }],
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
    { data: projects },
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
    supabase
      .from("projects")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("name"),
  ]);

  // The linked project is resolved with its own query: the Finance
  // migration adds invoices.project_id, and folding a projects join into
  // the main select would break this page before that migration runs.
  const linkedProjectId = invoice.project_id ?? null;
  let linkedProject: { id: string; name: string } | null = null;
  if (linkedProjectId) {
    const { data: projectData } = await supabase
      .from("projects")
      .select("id, name")
      .eq("id", linkedProjectId)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle();
    linkedProject = projectData;
  }

  const items = (itemsData ?? []) as InvoiceItem[];
  const payments = (paymentsData ?? []) as Payment[];
  const products = (productsData ?? []) as Product[];

  const paidCents = payments.reduce((sum, payment) => sum + payment.amount_cents, 0);
  const totals = computeInvoiceTotals(items, Number(invoice.tax_rate), paidCents);
  // The status this page shows and acts on: derived from the money
  // (the one rule), never the raw stored flag.
  const displayStatus = effectiveInvoiceStatus(
    invoice.status,
    totals,
    invoice.due_date
  );
  const clientName =
    invoice.companies?.name ??
    (invoice.contacts ? contactName(invoice.contacts) : "No client linked");
  const publicPath = `/i/${invoice.id}`;

  return (
    <main className={ui.page}>
      <div className={ui.docWrap}>
        <Link href="/control/invoices" className={ui.docBack}>
          ← All invoices
        </Link>
        <div className={ui.docIconSlot}>
          <Receipt size={30} strokeWidth={1.6} />
        </div>
        <h1 className={ui.docTitle}>{invoice.number}</h1>
        <p className={ui.docSubtitle}>{clientName}</p>
        <div className={ui.docActions}>
          <span className={invoiceStatusBadgeClass(displayStatus)}>{displayStatus}</span>
          {STATUS_ACTIONS[displayStatus].map((action, index) => (
            <form key={action.status} action={setInvoiceStatus}>
              <input type="hidden" name="id" value={invoice.id} />
              <input type="hidden" name="status" value={action.status} />
              <button
                type="submit"
                className={`${ui.btnSmall} ${
                  action.status === "void"
                    ? ui.btnDanger
                    : index === 0
                      ? ui.btnPrimary
                      : ui.btnGhost
                }`}
              >
                {action.label}
              </button>
            </form>
          ))}
        </div>

        {query.error && (
          <div className={ui.error}>
            Something went wrong with that change. Please check the fields and try again.
          </div>
        )}

        <div className={ui.propList}>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Building2 size={15} /> Client
            </span>
            <span className={ui.propValue}>
              {invoice.companies ? (
                <Link href={`/control/crm/companies/${invoice.companies.id}`}>
                  {invoice.companies.name}
                </Link>
              ) : invoice.contacts ? (
                <Link href={`/control/crm/contacts/${invoice.contacts.id}`}>
                  {contactName(invoice.contacts)}
                </Link>
              ) : (
                <span className={ui.propMuted}>Empty</span>
              )}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Folder size={15} /> Project
            </span>
            <span className={ui.propValue}>
              {linkedProject ? (
                <Link href={`/control/projects/${linkedProject.id}`}>
                  {linkedProject.name}
                </Link>
              ) : (
                <span className={ui.propMuted}>Empty</span>
              )}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CircleDot size={15} /> Status
            </span>
            <span className={ui.propValue}>
              <span className={invoiceStatusBadgeClass(displayStatus)}>{displayStatus}</span>
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CalendarDays size={15} /> Issued
            </span>
            <span className={ui.propValue}>{invoice.issue_date}</span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CalendarClock size={15} /> Due
            </span>
            <span className={ui.propValue}>
              {invoice.due_date ?? <span className={ui.propMuted}>Empty</span>}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Globe size={15} /> Currency
            </span>
            <span className={ui.propValue}>{invoice.currency}</span>
          </div>
        </div>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Details</h2>
          <p className={ui.docSectionHint}>Client, dates and tax for this invoice.</p>
            <form action={updateInvoiceDetails} className={ui.form}>
              <input type="hidden" name="id" value={invoice.id} />
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Company</span>
                  <select className={ui.select} name="company_id" defaultValue={invoice.company_id ?? ""}>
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
                  <select className={ui.select} name="contact_id" defaultValue={invoice.contact_id ?? ""}>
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
                  <select className={ui.select} name="project_id" defaultValue={linkedProjectId ?? ""}>
                    <option value="">No project</option>
                    {(projects ?? []).map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Issue date</span>
                  <input className={ui.input} name="issue_date" type="date" defaultValue={invoice.issue_date} />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Due date</span>
                  <input className={ui.input} name="due_date" type="date" defaultValue={invoice.due_date ?? ""} />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Tax rate %</span>
                  <input
                    className={ui.input}
                    name="tax_rate"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={invoice.tax_rate}
                  />
                </label>
              </div>
              <label className={ui.field}>
                <span className={ui.label}>Notes</span>
                <textarea className={ui.textarea} name="notes" defaultValue={invoice.notes ?? ""} />
              </label>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Save details
                </button>
              </div>
            </form>
          </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Line items</h2>
          <p className={ui.docSectionHint}>What this invoice charges for.</p>
            {items.length === 0 ? (
              <p className={ui.cellMuted}>No line items yet. Add the first one below.</p>
            ) : (
              <div className={ui.dbWrap}>
              <table className={ui.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 220 }} />
                  <col style={{ minWidth: 70 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 90 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={ui.dbTh}>
                        <Receipt size={13} /> Description
                      </span>
                    </th>
                    <th style={{ textAlign: "right" }}>Qty</th>
                    <th style={{ textAlign: "right" }}>Unit price</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.description}</td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>{Number(item.quantity)}</td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {formatMoney(item.unit_price_cents, invoice.currency)}
                      </td>
                      <td className={`${ui.mono} ${ui.cellStrong}`} style={{ textAlign: "right" }}>
                        {formatMoney(
                          Math.round(Number(item.quantity) * item.unit_price_cents),
                          invoice.currency
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <form action={removeInvoiceItem}>
                          <input type="hidden" name="invoice_id" value={invoice.id} />
                          <input type="hidden" name="item_id" value={item.id} />
                          <button type="submit" className={ui.btnQuietDanger}>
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

            <form action={addInvoiceItem} className={ui.form} style={{ marginTop: 18 }}>
              <input type="hidden" name="invoice_id" value={invoice.id} />
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Product (fills price)</span>
                  <select className={ui.select} name="product_id" defaultValue="">
                    <option value="">Custom item</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} — {formatMoney(product.price_cents, product.currency)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Description</span>
                  <input className={ui.input} name="description" placeholder="Defaults to product name" />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Qty</span>
                  <input className={ui.input} name="quantity" type="number" step="0.01" min="0" defaultValue="1" />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Unit price (USD)</span>
                  <input className={ui.input} name="unit_price" type="number" step="0.01" min="0" placeholder="From product" />
                </label>
              </div>
              <div>
                <button type="submit" className={ui.btnGhost}>
                  Add item
                </button>
              </div>
            </form>
        </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Public link</h2>
          <p className={ui.docSectionHint}>
            Anyone with this link can view a read-only copy of this invoice.
          </p>
          <input
            className={`${ui.input} ${ui.mono}`}
            readOnly
            value={publicPath}
            style={{ width: "100%" }}
          />
        </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Totals</h2>
          <p className={ui.docSectionHint}>Calculated from the line items and payments.</p>
            <div className={ui.listRow}>
              <span className={ui.cellMuted}>Subtotal</span>
              <span className={ui.mono}>{formatMoney(totals.subtotalCents, invoice.currency)}</span>
            </div>
            <div className={ui.listRow}>
              <span className={ui.cellMuted}>Tax ({Number(invoice.tax_rate)}%)</span>
              <span className={ui.mono}>{formatMoney(totals.taxCents, invoice.currency)}</span>
            </div>
            <div className={ui.listRow}>
              <span className={ui.cellStrong}>Total</span>
              <span className={`${ui.mono} ${ui.cellStrong}`}>
                {formatMoney(totals.totalCents, invoice.currency)}
              </span>
            </div>
            <div className={ui.listRow}>
              <span className={ui.cellMuted}>Paid</span>
              <span className={ui.mono}>{formatMoney(totals.paidCents, invoice.currency)}</span>
            </div>
            <div className={ui.listRow}>
              <span className={ui.cellStrong} style={{ fontSize: 15 }}>Balance due</span>
              <span
                className={`${ui.mono} ${ui.cellStrong}`}
                style={{ fontSize: 20, color: "#B42318" }}
              >
                {formatMoney(Math.max(totals.balanceCents, 0), invoice.currency)}
              </span>
            </div>
          </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Payments</h2>
          <p className={ui.docSectionHint}>Money recorded against this invoice.</p>
            {payments.length === 0 ? (
              <p className={ui.cellMuted}>No payments recorded yet.</p>
            ) : (
              payments.map((payment) => (
                <div key={payment.id} className={ui.listRow}>
                  <div>
                    <span className={`${ui.mono} ${ui.cellStrong}`}>
                      {formatMoney(payment.amount_cents, invoice.currency)}
                    </span>{" "}
                    <span className={`${ui.badge} ${ui.badgePurple}`}>{payment.method}</span>
                    <div className={ui.cellMuted}>
                      {new Date(payment.paid_at).toLocaleString()}
                      {payment.reference ? ` · Ref: ${payment.reference}` : ""}
                    </div>
                  </div>
                </div>
              ))
            )}

            <form action={recordPayment} className={ui.form} style={{ marginTop: 18 }}>
              <input type="hidden" name="invoice_id" value={invoice.id} />
              <label className={ui.field}>
                <span className={ui.label}>Amount (USD)</span>
                <input
                  className={ui.input}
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
                <span className={ui.label}>Reference</span>
                <input className={ui.input} name="reference" placeholder="Transaction ID, cheque no..." />
              </label>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Record payment
                </button>
              </div>
            </form>
        </section>
      </div>
    </main>
  );
}
