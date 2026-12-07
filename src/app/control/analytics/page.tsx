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
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Analytics</p>
          <h1 className={styles.title}>
            Analytics, <em>the whole business.</em>
          </h1>
          <p className={styles.subtitle}>
            Sales, clients, projects, team and finance for{" "}
            {context.workspace.name} — {data.periodLabel}. Every number is
            computed from live records, and every estimate says so.
          </p>
        </div>
        <div className={styles.headerActions}>
          <form method="get" action="/control/analytics" className={styles.toolbar}>
            <select
              name="range"
              defaultValue={preset}
              className={styles.select}
              aria-label="Analytics period"
            >
              {ANALYTICS_PRESETS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <button type="submit" className={`${styles.btnPrimary} ${styles.btnSmall}`}>
              Apply
            </button>
          </form>
        </div>
      </header>

      {/* ---------- Sales ---------- */}
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Sales</h2>
        <p className={styles.panelHint}>
          Lead and deal movement in the selected period. Won and lost are
          counted when the deal was decided — see the note at the bottom
          for how decision dates are derived.
        </p>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <p className={styles.statLabel}>New leads</p>
            <p className={styles.statValue}>{data.newLeads}</p>
            <p className={styles.statHint}>
              Contacts created in this period at the lead stage.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>New contacts</p>
            <p className={styles.statValue}>{data.newContacts}</p>
            <p className={styles.statHint}>
              All contacts created in this period, every stage.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Deals created</p>
            <p className={styles.statValue}>{data.dealsCreated}</p>
            <p className={styles.statHint}>Deals opened in this period.</p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Deals won</p>
            <p className={styles.statValue}>{data.dealsWon}</p>
            <p className={styles.statHint}>
              Decided as won in this period. {data.dealsLost} lost in the
              same period.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Win rate</p>
            <p className={styles.statValue}>{percent(data.winRate)}</p>
            <p className={styles.statHint}>
              {data.winRate == null
                ? "No deals were decided in this period."
                : `Won out of ${data.dealsWon + data.dealsLost} decided deals.`}
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Avg sales cycle</p>
            <p className={styles.statValue}>
              {data.avgSalesCycleDays == null
                ? "—"
                : `${data.avgSalesCycleDays.toFixed(1)} days`}
            </p>
            <p className={styles.statHint}>
              {data.avgSalesCycleDays == null
                ? "No deals won in this period to measure."
                : "Creation to decision, averaged over deals won in this period."}
            </p>
          </div>
        </div>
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
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Clients</h2>
        <p className={styles.panelHint}>
          New business won and the money clients actually paid in this
          period.
        </p>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <p className={styles.statLabel}>New companies</p>
            <p className={styles.statValue}>{data.newCompanies}</p>
            <p className={styles.statHint}>Companies created in this period.</p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>New clients won</p>
            <p className={styles.statValue}>{data.newClientsWon}</p>
            <p className={styles.statHint}>
              Distinct companies (or contacts, where a deal has no company)
              behind deals won in this period.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Outstanding balances</p>
            <p className={styles.statValue}>{money(data.outstandingHeadlineCents)}</p>
            <p className={styles.statHint}>
              Owed on issued invoices right now, in {currency}.
              {othersText(
                data.outstandingOthers.map((o) => ({
                  currency: o.currency,
                  cents: o.cents,
                })),
              )}
            </p>
          </div>
        </div>
        <h3 className={styles.panelTitle}>Top clients by collected revenue</h3>
        {data.topClients.length === 0 ? (
          <p className={styles.panelHint}>
            No payments collected in this period yet.
          </p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Client</th>
                <th>Collected</th>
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
        )}
        <p className={styles.panelHint}>
          Payments collected in this period, in {currency}, grouped by the
          company on the invoice (falling back to its contact, then
          Unassigned).
        </p>
      </section>

      {/* ---------- Projects ---------- */}
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Projects</h2>
        <p className={styles.panelHint}>
          Delivery health: what is running now, what finished in this
          period, and how budgets are holding up.
        </p>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Active projects</p>
            <p className={styles.statValue}>{data.activeProjects}</p>
            <p className={styles.statHint}>
              {data.projectStatusBreakdown.length === 0
                ? "No projects yet."
                : data.projectStatusBreakdown
                    .map(
                      (row) =>
                        `${STATUS_LABELS[row.status] ?? row.status} ${row.count}`,
                    )
                    .join(" · ")}
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Completed in period</p>
            <p className={styles.statValue}>{data.projectsCompletedInPeriod}</p>
            <p className={styles.statHint}>
              Projects in the completed status, last updated in this period.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Overdue projects</p>
            <p className={styles.statValue}>{data.overdueProjects}</p>
            <p className={styles.statHint}>
              Past their due date and not completed, cancelled or archived.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Completion rate</p>
            <p className={styles.statValue}>{percent(data.completionRate)}</p>
            <p className={styles.statHint}>
              {data.completionRate == null
                ? "No projects finished (completed or cancelled) in this period."
                : "Completed out of projects finished in this period (completed + cancelled)."}
            </p>
          </div>
        </div>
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
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Team</h2>
        <p className={styles.panelHint}>
          Work finished in this period, what is late right now, and the
          time behind it.
        </p>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Tasks completed</p>
            <p className={styles.statValue}>{data.tasksCompletedInPeriod}</p>
            <p className={styles.statHint}>
              Top-level tasks marked done in this period.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Overdue tasks</p>
            <p className={styles.statValue}>{data.overdueTasks}</p>
            <p className={styles.statHint}>
              Past their due date and still open, right now.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Time logged</p>
            <p className={styles.statValue}>
              {formatMinutes(data.minutesLoggedInPeriod)}
            </p>
            <p className={styles.statHint}>
              Logged in this period. Running timers are not counted until
              they are stopped.
            </p>
          </div>
        </div>
        {data.memberLines.length === 0 ? (
          <p className={styles.panelHint}>No team members yet.</p>
        ) : (
          <div className={styles.tableWrap} style={{ border: "none" }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Completed in period</th>
                  <th>Open</th>
                  <th>Overdue</th>
                  <th>Time logged</th>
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
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Finance</h2>
        <p className={styles.panelHint}>
          The money summary for this period — the full breakdown lives in{" "}
          <Link href="/control/finance/reports">Financial reports</Link>.
        </p>
        <div className={styles.stats}>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Collected</p>
            <p className={styles.statValue}>{money(data.collectedCents)}</p>
            <p className={styles.statHint}>
              Cash received — payments dated in this period.
              {othersText(data.collectedOthers)}
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Expenses</p>
            <p className={styles.statValue}>{money(data.expensesCents)}</p>
            <p className={styles.statHint}>
              Expenses dated in this period.
              {othersText(data.expensesOthers)}
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Net</p>
            <p className={styles.statValue}>{money(data.netCents)}</p>
            <p className={styles.statHint}>
              Collected minus expenses, in {currency}.
            </p>
          </div>
          <div className={styles.stat}>
            <p className={styles.statLabel}>Outstanding receivables</p>
            <p className={styles.statValue}>{money(data.outstandingHeadlineCents)}</p>
            <p className={styles.statHint}>
              Still owed on issued invoices, right now.
              {othersText(
                data.outstandingOthers.map((o) => ({
                  currency: o.currency,
                  cents: o.cents,
                })),
              )}
            </p>
          </div>
        </div>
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
