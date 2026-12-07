import { formatMoney } from "@/lib/control/invoicing";
import { formatPortalDate, getPortalInvoices } from "@/lib/portal";
import PortalShell, { invoiceStatusBadge } from "../portal-shell";
import styles from "../portal.module.css";

export const instant = false;

export default async function PortalInvoicesPage() {
  const invoices = await getPortalInvoices();

  return (
    <PortalShell>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.pageTitle}>Invoices</h1>
          <p className={styles.pageSubtitle}>
            Invoices issued to you. Open one to view it in full or pay it.
          </p>
        </div>
      </div>

      <section className={styles.panel}>
        {!invoices || invoices.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No invoices yet</p>
            <p className={styles.emptyText}>
              When your team issues an invoice, it will appear here.
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Status</th>
                  <th>Issued</th>
                  <th>Due</th>
                  <th style={{ textAlign: "right" }}>Total</th>
                  <th style={{ textAlign: "right" }}>Paid</th>
                  <th style={{ textAlign: "right" }}>Balance</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td style={{ fontWeight: 600 }}>{invoice.number}</td>
                    <td>
                      <span className={invoiceStatusBadge(invoice.status)}>
                        {invoice.status}
                      </span>
                    </td>
                    <td>{formatPortalDate(invoice.issue_date)}</td>
                    <td>{formatPortalDate(invoice.due_date)}</td>
                    <td className={styles.numCell}>
                      {formatMoney(invoice.total_cents, invoice.currency)}
                    </td>
                    <td className={styles.numCell}>
                      {formatMoney(invoice.paid_cents, invoice.currency)}
                    </td>
                    <td
                      className={styles.numCell}
                      style={{ fontWeight: invoice.balance_cents > 0 ? 600 : 400 }}
                    >
                      {formatMoney(invoice.balance_cents, invoice.currency)}
                    </td>
                    <td className={styles.numCell}>
                      <a
                        href={`/i/${invoice.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.rowTitle}
                        style={{ fontSize: 13.5 }}
                      >
                        View / pay →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PortalShell>
  );
}
