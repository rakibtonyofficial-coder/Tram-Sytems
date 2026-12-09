import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/control/invoicing";
import {
  REPORT_PRESETS,
  isReportPreset,
  loadFinanceReport,
  type ReportPreset,
} from "./compute";
import {
  Building2,
  CalendarDays,
  ChartColumn,
  CircleDot,
  Folder,
  Hash,
  Receipt,
  Tag,
  Wallet,
} from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Financial reports (spec Page 9.6). Every figure is computed from real
// invoices, payments and expenses — see compute.ts for the exact bases,
// which are also documented in the note at the bottom of this page.

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function othersHint(
  label: string,
  others: { currency: string; cents: number }[],
): string | null {
  if (others.length === 0) return null;
  const parts = others.map((o) => `${formatMoney(o.cents, o.currency)} in ${o.currency}`);
  return `${label}: ${parts.join(", ")} (kept separate — currencies are never merged).`;
}

function ShareBar({ share }: { share: number }) {
  return (
    <div className={styles.progressTrack} style={{ minWidth: 90 }}>
      <div
        className={styles.progressFill}
        style={{ width: `${Math.min(Math.max(share, 0), 100)}%` }}
      />
    </div>
  );
}

export default async function FinanceReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const preset: ReportPreset = isReportPreset(params.range)
    ? params.range
    : "this-month";

  const report = await loadFinanceReport(supabase, context.workspace.id, preset);
  const currency = report.headlineCurrency;
  const money = (cents: number) => formatMoney(cents, currency);

  const collectedOthers = othersHint("Also collected", report.otherCollected);
  const issuedOthers = othersHint("Also issued", report.otherIssued);
  const expensesOthers = othersHint("Also spent", report.otherExpenses);

  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <ChartColumn size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Financial reports</h1>
        </div>
        <div className={styles.headerActions}>
          <form method="get" action="/control/finance/reports" className={styles.toolbar}>
            <select
              name="range"
              defaultValue={preset}
              className={styles.quietSelect}
              aria-label="Report period"
            >
              {REPORT_PRESETS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.btnPrimary}>
              Apply
            </button>
          </form>
          <Link
            href={`/control/finance/reports/export?range=${preset}`}
            className={styles.btnGhost}
          >
            Export P&amp;L CSV
          </Link>
        </div>
      </div>

      <p className={styles.summaryLine}>
        Profit &amp; loss, revenue by client and project, expenses by
        category and outstanding receivables for{" "}
        <strong>{context.workspace.name}</strong> — {report.period.label}.
        Cash collected and invoices issued are always shown on their own
        bases, never mixed.
      </p>

      {!report.expensesReady || !report.projectReady ? (
        <div className={styles.notice}>
          The Finance migration (20261207004000_finance.sql) is not live yet, so
          expense figures and revenue-by-project read as zero for now. Invoice,
          payment and receivable figures are fully live.
        </div>
      ) : null}

      {/* ---------- Profit & loss summary ---------- */}
      <div className={styles.bigFigures}>
        <div>
          <p className={styles.bigFigureLabel}>Collected income</p>
          <p className={styles.bigFigureValue}>{money(report.collectedCents)}</p>
          <p className={styles.bigFigureSub}>
            Cash received — payments dated in this period.
            {collectedOthers ? ` ${collectedOthers}` : ""}
          </p>
        </div>
        <div>
          <p className={styles.bigFigureLabel}>Expenses</p>
          <p className={styles.bigFigureValue}>{money(report.expensesCents)}</p>
          <p className={styles.bigFigureSub}>
            Expenses dated in this period.
            {expensesOthers ? ` ${expensesOthers}` : ""}
          </p>
        </div>
        <div>
          <p className={styles.bigFigureLabel}>Net</p>
          <p className={styles.bigFigureValue}>{money(report.netCents)}</p>
          <p className={styles.bigFigureSub}>
            Collected minus expenses, in {currency}.
          </p>
        </div>
        <div>
          <p className={styles.bigFigureLabel}>Issued (for context)</p>
          <p className={styles.bigFigureValue}>{money(report.issuedCents)}</p>
          <p className={styles.bigFigureSub}>
            Invoice totals issued in this period — not cash received.
            {issuedOthers ? ` ${issuedOthers}` : ""}
          </p>
        </div>
      </div>

      {/* ---------- Monthly breakdown ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Monthly breakdown</h2>
        <p className={styles.panelHint}>
          Collected and expenses per month inside the selected period, in{" "}
          {currency}.
        </p>
        <div className={styles.dbWrap}>
          <table className={styles.dbTable}>
            <colgroup>
              <col style={{ minWidth: 170 }} />
              <col style={{ minWidth: 130 }} />
              <col style={{ minWidth: 130 }} />
              <col style={{ minWidth: 130 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className={styles.dbTh}>
                    <CalendarDays size={13} /> Month
                  </span>
                </th>
                <th>
                  <span className={styles.dbTh}>
                    <Wallet size={13} /> Collected
                  </span>
                </th>
                <th>
                  <span className={styles.dbTh}>
                    <Receipt size={13} /> Expenses
                  </span>
                </th>
                <th>
                  <span className={styles.dbTh}>
                    <ChartColumn size={13} /> Net
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {report.monthly.map((line) => (
                <tr key={line.key}>
                  <td className={styles.cellStrong}>{line.label}</td>
                  <td>{money(line.collectedCents)}</td>
                  <td>{money(line.expensesCents)}</td>
                  <td>{money(line.netCents)}</td>
                </tr>
              ))}
              <tr>
                <td className={styles.cellStrong}>Total</td>
                <td className={styles.cellStrong}>{money(report.collectedCents)}</td>
                <td className={styles.cellStrong}>{money(report.expensesCents)}</td>
                <td className={styles.cellStrong}>{money(report.netCents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------- Revenue by client / project ---------- */}
      <div className={styles.grid2}>
        <section className={styles.plainSection}>
          <h2 className={styles.plainSectionTitle}>Revenue by client</h2>
          <p className={styles.panelHint}>
            Payments collected in this period, grouped by the company on the
            invoice (falling back to its contact, then Unassigned).
          </p>
          {report.byClient.length === 0 ? (
            <p className={styles.panelHint}>No payments collected in this period.</p>
          ) : (
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 160 }} />
                  <col style={{ minWidth: 80 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 110 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={styles.dbTh}>
                        <Building2 size={13} /> Client
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Hash size={13} /> Invoices
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Wallet size={13} /> Collected
                      </span>
                    </th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byClient.map((row) => (
                    <tr key={row.name}>
                      <td className={styles.cellStrong}>{row.name}</td>
                      <td>{row.invoiceCount}</td>
                      <td>{money(row.collectedCents)}</td>
                      <td>
                        <ShareBar share={row.share} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={styles.plainSection}>
          <h2 className={styles.plainSectionTitle}>Revenue by project</h2>
          <p className={styles.panelHint}>
            Payments collected in this period, grouped by the project linked
            to the invoice. Invoices with no project are grouped honestly as
            “No project”.
          </p>
          {report.byProject.length === 0 ? (
            <p className={styles.panelHint}>No payments collected in this period.</p>
          ) : (
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 160 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 110 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={styles.dbTh}>
                        <Folder size={13} /> Project
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Wallet size={13} /> Collected
                      </span>
                    </th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byProject.map((row) => (
                    <tr key={row.projectId ?? "none"}>
                      <td className={styles.cellStrong}>
                        {row.projectId ? (
                          <Link href={`/control/projects/${row.projectId}`}>{row.name}</Link>
                        ) : (
                          row.name
                        )}
                      </td>
                      <td>{money(row.collectedCents)}</td>
                      <td>
                        <ShareBar share={row.share} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* ---------- Expenses by category / aging ---------- */}
      <div className={styles.grid2}>
        <section className={styles.plainSection}>
          <h2 className={styles.plainSectionTitle}>Expenses by category</h2>
          <p className={styles.panelHint}>
            Expenses dated in this period, grouped by category, in {currency}.
          </p>
          {report.byCategory.length === 0 ? (
            <p className={styles.panelHint}>
              {report.expensesReady
                ? "No expenses recorded in this period."
                : "Expenses arrive with the Finance migration."}
            </p>
          ) : (
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 140 }} />
                  <col style={{ minWidth: 70 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 110 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={styles.dbTh}>
                        <Tag size={13} /> Category
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Hash size={13} /> Count
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Wallet size={13} /> Total
                      </span>
                    </th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byCategory.map((row) => (
                    <tr key={row.category}>
                      <td className={styles.cellStrong}>{row.category}</td>
                      <td>{row.count}</td>
                      <td>{money(row.totalCents)}</td>
                      <td>
                        <ShareBar share={row.share} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={styles.plainSection}>
          <h2 className={styles.plainSectionTitle}>Receivables aging</h2>
          <p className={styles.panelHint}>
            Outstanding balances in {currency} by how long they have been
            overdue, as of today.
            {report.receivablesOther.length > 0
              ? ` Plus ${report.receivablesOther
                  .map((o) => `${formatMoney(o.cents, o.currency)} in ${o.currency}`)
                  .join(", ")} kept separate.`
              : ""}
          </p>
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 150 }} />
                <col style={{ minWidth: 90 }} />
                <col style={{ minWidth: 120 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <CircleDot size={13} /> Bucket
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Hash size={13} /> Invoices
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Balance
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.aging.map((bucket) => (
                  <tr key={bucket.label}>
                    <td className={styles.cellStrong}>{bucket.label}</td>
                    <td>{bucket.count}</td>
                    <td>{money(bucket.cents)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={styles.cellStrong}>Total outstanding</td>
                  <td className={styles.cellStrong}>
                    {report.aging.reduce((sum, b) => sum + b.count, 0)}
                  </td>
                  <td className={styles.cellStrong}>{money(report.receivablesTotalCents)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* ---------- Outstanding receivables ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Outstanding receivables</h2>
        <p className={styles.panelHint}>
          Every issued invoice with a balance still owed — total minus all
          payments recorded against it. Draft and void invoices are excluded.
        </p>
        {report.receivables.length === 0 ? (
          <p className={styles.panelHint}>Nothing outstanding — every issued invoice is settled.</p>
        ) : (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 150 }} />
                <col style={{ minWidth: 170 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 110 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <Receipt size={13} /> Invoice
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Building2 size={13} /> Client
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CalendarDays size={13} /> Due date
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Total
                    </span>
                  </th>
                  <th>Paid</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {report.receivables.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/control/invoices/${row.id}`}>{row.number}</Link>
                      {row.daysOverdue > 0 ? (
                        <>
                          {" "}
                          <span className={`${styles.badge} ${styles.badgeRed}`}>
                            {row.daysOverdue}d overdue
                          </span>
                        </>
                      ) : null}
                    </td>
                    <td>{row.clientName}</td>
                    <td className={styles.cellMuted}>{formatDate(row.dueDate)}</td>
                    <td>{formatMoney(row.totalCents, row.currency)}</td>
                    <td>{formatMoney(row.paidCents, row.currency)}</td>
                    <td className={styles.cellStrong}>
                      {formatMoney(row.balanceCents, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---------- Documented calculations ---------- */}
      <div className={styles.notice}>
        How these figures are calculated: <strong>Collected</strong> is cash
        actually received — payments summed by their payment date.{" "}
        <strong>Issued</strong> is invoice totals (line items plus tax) summed
        by issue date, excluding drafts and voids — it is not cash.{" "}
        <strong>Balances</strong> are invoice total minus every payment
        recorded against that invoice, regardless of date.{" "}
        <strong>Expenses</strong> are summed by their expense date. Currencies
        are never converted or merged: headline figures are in {currency},
        and amounts in other currencies are listed separately wherever they
        occur.
      </div>
    </div>
  );
}
