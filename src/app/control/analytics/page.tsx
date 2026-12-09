import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/control/invoicing";
import {
  ANALYTICS_PRESETS,
  isAnalyticsPreset,
  loadAnalyticsOverview,
  type AnalyticsPreset,
} from "./compute";
import {
  Building2,
  CalendarClock,
  ChartColumn,
  CircleDot,
  Clock,
  Hash,
  User,
  Wallet,
} from "lucide-react";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Analytics overview (spec Page 10.1). Every figure is computed from
// real CRM, project, task and finance data — see compute.ts for the
// exact bases, and the "How to read this" note at the bottom of the
// page, which lists every proxy in plain language.

/** Deal values are stored in major units, unlike invoice cents. */
function formatMajor(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("en-US")}`;
  }
}

function formatMinutes(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function percent(value: number | null): string {
  return value == null ? "—" : `${Math.round(value)}%`;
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

const STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  not_started: "Not started",
  active: "Active",
  on_hold: "On hold",
  at_risk: "At risk",
  completed: "Completed",
  cancelled: "Cancelled",
  archived: "Archived",
};

export default async function AnalyticsOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const preset: AnalyticsPreset = isAnalyticsPreset(params.range)
    ? params.range
    : "this_month";

  const data = await loadAnalyticsOverview(supabase, context.workspace.id, preset);
  const currency = data.financeHeadlineCurrency;
  const money = (cents: number) => formatMoney(cents, currency);

  const othersText = (list: { currency: string; cents: number }[]) =>
    list.length === 0
      ? ""
      : ` Plus ${list
          .map((o) => `${formatMoney(o.cents, o.currency)} in ${o.currency}`)
          .join(", ")}, kept separate.`;

  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <ChartColumn size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Analytics</h1>
        </div>
        <div className={styles.headerActions}>
          <form method="get" action="/control/analytics" className={styles.toolbar}>
            <select
              name="range"
              defaultValue={preset}
              className={styles.quietSelect}
              aria-label="Analytics period"
            >
              {ANALYTICS_PRESETS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button type="submit" className={styles.btnPrimary}>
              Apply
            </button>
          </form>
        </div>
      </div>

      <p className={styles.summaryLine}>
        Sales, clients, projects, team and finance for{" "}
        <strong>{context.workspace.name}</strong> — {data.periodLabel}.
        Every number is computed from live records, and every estimate
        says so.
      </p>

      {/* ---------- Sales ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Sales</h2>
        <p className={styles.panelHint}>
          Lead and deal movement in the selected period. Won and lost are
          counted when the deal was decided — see the note at the bottom
          for how decision dates are derived.
        </p>
        <p className={styles.summaryLine}>
          New leads <strong>{data.newLeads}</strong> (contacts created at
          the lead stage) · New contacts <strong>{data.newContacts}</strong>{" "}
          · Deals created <strong>{data.dealsCreated}</strong> · Deals won{" "}
          <strong>{data.dealsWon}</strong> ({data.dealsLost} lost in the
          same period) · Win rate <strong>{percent(data.winRate)}</strong>
          {data.winRate == null
            ? " (no deals were decided in this period)"
            : ` (won out of ${data.dealsWon + data.dealsLost} decided deals)`}{" "}
          · Average sales cycle{" "}
          <strong>
            {data.avgSalesCycleDays == null
              ? "—"
              : `${data.avgSalesCycleDays.toFixed(1)} days`}
          </strong>
          {data.avgSalesCycleDays == null
            ? " (no deals won in this period to measure)"
            : " (creation to decision, averaged over deals won)"}
        </p>
        <p className={styles.panelHint}>
          Open pipeline now:{" "}
          <strong>
            {data.openPipelineHeadline
              ? `${formatMajor(
                  data.openPipelineHeadline.total,
                  data.openPipelineHeadline.currency,
                )} across ${data.openDealCount} open deal${data.openDealCount === 1 ? "" : "s"}`
              : "no open deals"}
          </strong>
          {data.openPipelineOthers.length > 0
            ? ` — plus ${data.openPipelineOthers
                .map((o) => `${formatMajor(o.total, o.currency)} in ${o.currency}`)
                .join(", ")}, kept separate.`
            : "."}{" "}
          Pipeline value is a current snapshot, not a period figure.
        </p>
      </section>

      {/* ---------- Clients ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Clients</h2>
        <p className={styles.panelHint}>
          New business won and the money clients actually paid in this
          period.
        </p>
        <p className={styles.summaryLine}>
          New companies <strong>{data.newCompanies}</strong> · New clients
          won <strong>{data.newClientsWon}</strong> (distinct companies, or
          contacts where a deal has no company, behind deals won) ·
          Outstanding balances{" "}
          <strong>{money(data.outstandingHeadlineCents)}</strong> (owed on
          issued invoices right now, in {currency})
          {othersText(
            data.outstandingOthers.map((o) => ({
              currency: o.currency,
              cents: o.cents,
            })),
          )}
        </p>
        <h3 className={styles.panelTitle} style={{ marginTop: 18 }}>
          Top clients by collected revenue
        </h3>
        {data.topClients.length === 0 ? (
          <p className={styles.panelHint}>
            No payments collected in this period yet.
          </p>
        ) : (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 200 }} />
                <col style={{ minWidth: 130 }} />
                <col style={{ minWidth: 130 }} />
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
                      <Wallet size={13} /> Collected
                    </span>
                  </th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {data.topClients.map((row) => (
                  <tr key={row.name}>
                    <td className={styles.cellStrong}>{row.name}</td>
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
        <p className={styles.panelHint}>
          Payments collected in this period, in {currency}, grouped by the
          company on the invoice (falling back to its contact, then
          Unassigned).
        </p>
      </section>

      {/* ---------- Projects ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Projects</h2>
        <p className={styles.panelHint}>
          Delivery health: what is running now, what finished in this
          period, and how budgets are holding up.
        </p>
        <p className={styles.summaryLine}>
          Active projects <strong>{data.activeProjects}</strong>
          {data.projectStatusBreakdown.length === 0
            ? " (no projects yet)"
            : ` (${data.projectStatusBreakdown
                .map(
                  (row) =>
                    `${STATUS_LABELS[row.status] ?? row.status} ${row.count}`,
                )
                .join(" · ")})`}{" "}
          · Completed in period{" "}
          <strong>{data.projectsCompletedInPeriod}</strong> · Overdue
          projects <strong>{data.overdueProjects}</strong> (past their due
          date and not completed, cancelled or archived) · Completion rate{" "}
          <strong>{percent(data.completionRate)}</strong>
          {data.completionRate == null
            ? " (no projects finished — completed or cancelled — in this period)"
            : " (completed out of projects finished: completed + cancelled)"}
        </p>
        <p className={styles.panelHint}>
          {!data.budgetReady ? (
            <>
              Budget utilization arrives with the Projects Depth and Finance
              migrations (project budgets and invoice-to-project links), so
              it is not shown yet rather than estimated.
            </>
          ) : data.budgetProjectCount === 0 ? (
            <>
              Budget utilization: no projects have a budget set yet, so
              there is nothing honest to measure against.
            </>
          ) : data.budgetLinkedCount === 0 ? (
            <>
              Budget utilization: {data.budgetProjectCount} project
              {data.budgetProjectCount === 1 ? " has" : "s have"} a budget,
              but no issued invoices are linked to a budgeted project yet —
              link invoices to projects to track utilization here.
            </>
          ) : (
            <>
              Budget utilization: across the {data.budgetLinkedCount}{" "}
              budgeted project{data.budgetLinkedCount === 1 ? "" : "s"} with
              issued invoices linked, invoicing averages{" "}
              <strong>{percent(data.budgetAvgUtilization)}</strong> of
              budget; {data.budgetOverCount}{" "}
              {data.budgetOverCount === 1 ? "project is" : "projects are"}{" "}
              invoiced beyond budget. Only invoices in each project&apos;s
              own currency count toward its budget.
            </>
          )}
        </p>
      </section>

      {/* ---------- Team ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Team</h2>
        <p className={styles.panelHint}>
          Work finished in this period, what is late right now, and the
          time behind it.
        </p>
        <p className={styles.summaryLine}>
          Tasks completed <strong>{data.tasksCompletedInPeriod}</strong>{" "}
          (top-level tasks marked done) · Overdue tasks{" "}
          <strong>{data.overdueTasks}</strong> (past their due date and
          still open, right now) · Time logged{" "}
          <strong>{formatMinutes(data.minutesLoggedInPeriod)}</strong>{" "}
          (running timers are not counted until they are stopped)
        </p>
        {data.memberLines.length === 0 ? (
          <p className={styles.panelHint}>No team members yet.</p>
        ) : (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 180 }} />
                <col style={{ minWidth: 150 }} />
                <col style={{ minWidth: 80 }} />
                <col style={{ minWidth: 90 }} />
                <col style={{ minWidth: 120 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <User size={13} /> Member
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Hash size={13} /> Completed in period
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CircleDot size={13} /> Open
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CalendarClock size={13} /> Overdue
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Clock size={13} /> Time logged
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.memberLines.map((row) => (
                  <tr key={row.userId ?? "unassigned"}>
                    <td className={styles.cellStrong}>{row.name}</td>
                    <td>{row.completedInPeriod}</td>
                    <td>{row.open}</td>
                    <td>
                      {row.overdue > 0 ? (
                        <span className={`${styles.badge} ${styles.badgeRed}`}>
                          {row.overdue}
                        </span>
                      ) : (
                        row.overdue
                      )}
                    </td>
                    <td>{formatMinutes(row.minutesInPeriod)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.panelHint}>
          Completed and time are period figures per member; open and
          overdue are current snapshots.
        </p>
      </section>

      {/* ---------- Finance ---------- */}
      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Finance</h2>
        <p className={styles.panelHint}>
          The money summary for this period — the full breakdown lives in{" "}
          <Link href="/control/finance/reports">Financial reports</Link>.
        </p>
        <p className={styles.summaryLine}>
          Collected <strong>{money(data.collectedCents)}</strong> (cash
          received — payments dated in this period)
          {othersText(data.collectedOthers)} · Expenses{" "}
          <strong>{money(data.expensesCents)}</strong>
          {othersText(data.expensesOthers)} · Net{" "}
          <strong>{money(data.netCents)}</strong> (collected minus
          expenses, in {currency}) · Outstanding receivables{" "}
          <strong>{money(data.outstandingHeadlineCents)}</strong> (still
          owed on issued invoices, right now)
          {othersText(
            data.outstandingOthers.map((o) => ({
              currency: o.currency,
              cents: o.cents,
            })),
          )}
        </p>
      </section>

      {/* ---------- How to read this ---------- */}
      <div className={styles.notice}>
        How to read this: <strong>Period figures</strong> count records
        dated inside the selected period; <strong>“now” figures</strong>{" "}
        (open pipeline, active and overdue projects, overdue tasks,
        outstanding balances) are current snapshots that do not change
        with the period. <strong>Won/lost timing:</strong> Brand You Brain
        does not store a separate close date for deals, so a deal counts
        as decided in the period its record was last updated while in the
        Won or Lost stage (status and stage are kept in sync) — the same
        proxy Forecasting uses. <strong>Sales cycle</strong> is measured
        the same way, from deal creation to that last update.{" "}
        <strong>Project completion timing</strong> also uses the
        last-updated date, because projects store no completion
        timestamp; task completion uses the real completion timestamp
        recorded when a task is marked done. <strong>Deal values</strong>{" "}
        are stored in major units (whole ৳/$), invoice money in cents —
        the two are never mixed. <strong>Currencies are never converted
        or merged:</strong> each money figure uses a headline currency and
        lists other currencies separately. <strong>Collected</strong>{" "}
        means cash actually received (payments by payment date), never
        invoices issued.
      </div>
    </div>
  );
}
