import { notFound } from "next/navigation";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import type { PublicInvoice } from "@/types/control/invoicing";
import styles from "./invoice.module.css";

// Public read-only invoice: data comes only from the get_public_invoice RPC.
export const instant = false;

function stampClass(status: PublicInvoice["status"]): string {
  if (status === "paid") return styles.stampPaid;
  if (status === "sent" || status === "overdue") return styles.stampDue;
  return styles.stampNeutral;
}

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_public_invoice", {
    p_invoice_id: id,
  });

  if (!data) notFound();
  const invoice = data as PublicInvoice;

  const totals = computeInvoiceTotals(
    invoice.items ?? [],
    Number(invoice.tax_rate),
    Number(invoice.payments_total_cents ?? 0)
  );
  const clientName = invoice.company_name ?? invoice.contact_name;
  const unpaid =
    invoice.status === "sent" ||
    invoice.status === "overdue" ||
    invoice.status === "draft";

  return (
    <main className={styles.page}>
      <article className={styles.sheet}>
        <header className={styles.head}>
          <div>
            <p className={styles.docTitle}>{invoice.workspace_name}</p>
            <h1 className={styles.business}>Invoice</h1>
            {clientName && (
              <p style={{ margin: "6px 0 0", fontSize: 14 }}>
                Billed to: {clientName}
                {invoice.company_name && invoice.contact_name
                  ? ` (${invoice.contact_name})`
                  : ""}
              </p>
            )}
          </div>
          <div>
            <p className={styles.number}>{invoice.number}</p>
            <p style={{ textAlign: "right", margin: "10px 0 0" }}>
              <span className={`${styles.stamp} ${stampClass(invoice.status)}`}>
                {invoice.status}
              </span>
            </p>
          </div>
        </header>

        <dl className={styles.meta}>
          <div>
            <dt>Issue date</dt>
            <dd>{invoice.issue_date}</dd>
          </div>
          {invoice.due_date && (
            <div>
              <dt>Due date</dt>
              <dd>{invoice.due_date}</dd>
            </div>
          )}
          <div>
            <dt>Currency</dt>
            <dd>{invoice.currency}</dd>
          </div>
        </dl>

        <table className={styles.table}>
          <thead>
            <tr>
              <th>Description</th>
              <th className={styles.num}>Qty</th>
              <th className={styles.num}>Unit price</th>
              <th className={styles.num}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.items ?? []).map((item, index) => (
              <tr key={index}>
                <td>{item.description}</td>
                <td className={styles.num}>{Number(item.quantity)}</td>
                <td className={styles.num}>
                  {formatMoney(item.unit_price_cents, invoice.currency)}
                </td>
                <td className={styles.num}>
                  {formatMoney(
                    Math.round(Number(item.quantity) * item.unit_price_cents),
                    invoice.currency
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className={styles.totals}>
          <p>
            <span>Subtotal</span>
            <span>{formatMoney(totals.subtotalCents, invoice.currency)}</span>
          </p>
          {totals.taxCents > 0 && (
            <p>
              <span>Tax ({Number(invoice.tax_rate)}%)</span>
              <span>{formatMoney(totals.taxCents, invoice.currency)}</span>
            </p>
          )}
          <p className={styles.grand}>
            <span>Total</span>
            <span>{formatMoney(totals.totalCents, invoice.currency)}</span>
          </p>
          <p>
            <span>Paid</span>
            <span>{formatMoney(totals.paidCents, invoice.currency)}</span>
          </p>
          <p className={styles.grand}>
            <span>Balance due</span>
            <span>
              {formatMoney(Math.max(totals.balanceCents, 0), invoice.currency)}
            </span>
          </p>
        </div>

        {invoice.notes && <p className={styles.notes}>{invoice.notes}</p>}

        {unpaid && totals.balanceCents > 0 && (
          <p className={styles.payNote}>
            To pay this invoice, please contact {invoice.workspace_name}{" "}
            directly and quote invoice {invoice.number}.
          </p>
        )}
      </article>
    </main>
  );
}
