import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  expectedClosing,
  summarizeOpenPipeline,
  winLossSummary,
  type ForecastDeal,
} from "@/lib/control/sales";
import { createClient } from "@/lib/supabase/server";
import { upsertTarget } from "./actions";
import { LineChart, Wallet } from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Sales forecasting (spec Page 3.6). Everything is calculated from real
// deals in the workspace. Definitions (also shown on the page):
// - Expected revenue: open deals whose expected_close_date falls inside
//   the selected period. Open deals with no close date are excluded and
//   disclosed, never silently dropped.
// - Weighted revenue: the same set, each deal weighted by its stage's
//   probability.
// - Won revenue: deals with status 'won' whose updated_at falls inside
//   the period. Brand You Brain does not yet store a separate close
//   timestamp, so the last-updated date is the honest proxy.
// - Currencies are never merged: headline figures use the currency with
//   the most deals in scope, and the tables break down per currency.

type DealRow = {
  id: string;
  value: number | string;
  currency: string;
  status: string;
  expected_close_date: string | null;
  assigned_to: string | null;
  pipeline_id: string;
  stage_id: string;
  updated_at: string;
};

type TargetRow = {
  month: string;
  amount: number | string;
  currency: string;
};

type Period = "month" | "quarter" | "year";

const PERIODS: { value: Period; label: string }[] = [
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
];

const BASE_CURRENCIES = ["EUR", "USD", "GBP", "BDT"];

function formatMoney(value: number, currency: string): string {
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

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function monthKey(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function shortMonthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

type PeriodRange = {
  start: string; // YYYY-MM-DD, inclusive
  endExclusive: string; // YYYY-MM-DD, exclusive
  label: string;
  months: string[]; // 'YYYY-MM' keys covered by the period
};

function periodRange(period: Period, year: number, month: number): PeriodRange {
  const startYear = year;
  let startMonth = month;
  let monthCount = 1;

  if (period === "quarter") {
    startMonth = Math.floor((month - 1) / 3) * 3 + 1;
    monthCount = 3;
  } else if (period === "year") {
    startMonth = 1;
    monthCount = 12;
  }

  const months: string[] = [];
  for (let i = 0; i < monthCount; i += 1) {
    const t = addMonths(startYear, startMonth, i);
    months.push(monthKey(t.year, t.month));
  }

  const endT = addMonths(startYear, startMonth, monthCount);
  const start = `${monthKey(startYear, startMonth)}-01`;
  const endExclusive = `${monthKey(endT.year, endT.month)}-01`;

  let label: string;
  if (period === "month") {
    label = monthLabel(monthKey(year, month));
  } else if (period === "quarter") {
    const q = Math.floor((startMonth - 1) / 3) + 1;
    label = `Q${q} ${startYear} · ${shortMonthLabel(months[0])} – ${shortMonthLabel(months[months.length - 1])}`;
  } else {
    label = String(startYear);
  }

  return { start, endExclusive, label, months };
}

function parseAnchor(raw: string | undefined): { year: number; month: number } {
  if (raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) {
    const [y, m] = raw.split("-").map(Number);
    return { year: y, month: m };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

type BreakdownRow = {
  key: string;
  currency: string;
  openValue: number;
  weighted: number;
  wonValue: number;
  openCount: number;
  wonCount: number;
};

function weightedOfDeal(
  d: DealRow,
  probabilityByStage: Map<string, number>,
): number {
  return (
    (Number(d.value) || 0) * ((probabilityByStage.get(d.stage_id) ?? 0) / 100)
  );
}

// Groups the in-scope deals by a key (pipeline / salesperson) AND by
// currency, so amounts in different currencies are never merged into one
// figure. Pure and immutable: rows are computed with filter/reduce.
function buildBreakdown(
  openDeals: DealRow[],
  wonDeals: DealRow[],
  keyOf: (d: DealRow) => string,
  probabilityByStage: Map<string, number>,
  headlineCurrency: string,
): BreakdownRow[] {
  const groupKeys = new Map<string, { key: string; currency: string }>();
  for (const d of [...openDeals, ...wonDeals]) {
    const key = keyOf(d);
    groupKeys.set(`${key}|${d.currency}`, { key, currency: d.currency });
  }

  const rows = Array.from(groupKeys.values()).map(({ key, currency }) => {
    const open = openDeals.filter(
      (d) => keyOf(d) === key && d.currency === currency,
    );
    const won = wonDeals.filter(
      (d) => keyOf(d) === key && d.currency === currency,
    );
    return {
      key,
      currency,
      openValue: open.reduce((sum, d) => sum + (Number(d.value) || 0), 0),
      weighted: open.reduce(
        (sum, d) => sum + weightedOfDeal(d, probabilityByStage),
        0,
      ),
      wonValue: won.reduce((sum, d) => sum + (Number(d.value) || 0), 0),
      openCount: open.length,
      wonCount: won.length,
    };
  });

  return rows.sort((a, b) => {
    if (a.currency !== b.currency) {
      if (a.currency === headlineCurrency) return -1;
      if (b.currency === headlineCurrency) return 1;
      return a.currency.localeCompare(b.currency);
    }
    return b.openValue + b.wonValue - (a.openValue + a.wonValue);
  });
}

export default async function ForecastingPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    anchor?: string;
    saved?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const period: Period =
    params.period === "quarter" || params.period === "year"
      ? params.period
      : "month";
  const anchor = parseAnchor(params.anchor);
  const anchorKey = monthKey(anchor.year, anchor.month);
  const range = periodRange(period, anchor.year, anchor.month);
  const rangeStartMs = new Date(`${range.start}T00:00:00.000Z`).getTime();
  const rangeEndMs = new Date(`${range.endExclusive}T00:00:00.000Z`).getTime();

  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [dealsResult, pipelinesResult, stagesResult, targetsResult] =
    await Promise.all([
      supabase
        .from("deals")
        .select(
          "id, value, currency, status, expected_close_date, assigned_to, pipeline_id, stage_id, updated_at",
        )
        .eq("workspace_id", workspaceId)
        .limit(5000),
      supabase
        .from("pipelines")
        .select("id, name")
        .eq("workspace_id", workspaceId),
      supabase
        .from("pipeline_stages")
        .select("id, probability")
        .eq("workspace_id", workspaceId),
      supabase
        .from("sales_targets")
        .select("month, amount, currency")
        .eq("workspace_id", workspaceId),
    ]);

  const deals = (dealsResult.data ?? []) as DealRow[];

  // Lost reasons arrive with the Sales migration; read them in a
  // separate defensive query so a missing column never breaks the
  // rest of this page (the win/loss section just shows every lost
  // deal under "No reason recorded" until the column exists).
  const { data: lostReasonRows, error: lostReasonError } = await supabase
    .from("deals")
    .select("id, lost_reason")
    .eq("workspace_id", workspaceId)
    .limit(5000);
  const lostReasonByDeal = new Map<string, string | null>();
  if (!lostReasonError) {
    for (const row of (lostReasonRows ?? []) as {
      id: string;
      lost_reason: string | null;
    }[]) {
      lostReasonByDeal.set(row.id, row.lost_reason);
    }
  }
  const forecastDeals: ForecastDeal[] = deals.map((d) => ({
    value: d.value,
    currency: d.currency,
    status: d.status,
    pipeline_id: d.pipeline_id,
    stage_id: d.stage_id,
    expected_close_date: d.expected_close_date,
    lost_reason: lostReasonByDeal.get(d.id) ?? null,
  }));
  const pipelines = (pipelinesResult.data ?? []) as {
    id: string;
    name: string;
  }[];
  const stages = (stagesResult.data ?? []) as {
    id: string;
    probability: number;
  }[];
  // The sales_targets table arrives with the Sales migration; until it
  // runs this query errors and the target panel renders disabled.
  const targetsAvailable = !targetsResult.error;
  const targets = targetsAvailable
    ? ((targetsResult.data ?? []) as TargetRow[])
    : [];

  const probabilityByStage = new Map(
    stages.map((s) => [s.id, Number(s.probability) || 0]),
  );
  const pipelineName = new Map(pipelines.map((p) => [p.id, p.name]));

  // Salesperson names for the deal owners present in the data.
  const ownerIds = Array.from(
    new Set(deals.map((d) => d.assigned_to).filter(Boolean)),
  ) as string[];
  const { data: profileRows } = ownerIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", ownerIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const ownerName = new Map(
    (profileRows ?? []).map((p) => [
      p.id,
      p.full_name?.trim() || "Team member",
    ]),
  );

  const inPeriod = (date: string | null) =>
    date !== null && date >= range.start && date < range.endExclusive;

  const openInPeriod = deals.filter(
    (d) => d.status === "open" && inPeriod(d.expected_close_date),
  );
  const openNoDate = deals.filter(
    (d) => d.status === "open" && !d.expected_close_date,
  );
  const wonInPeriod = deals.filter((d) => {
    if (d.status !== "won") return false;
    const t = new Date(d.updated_at).getTime();
    return Number.isFinite(t) && t >= rangeStartMs && t < rangeEndMs;
  });

  const weightedOf = (d: DealRow) => weightedOfDeal(d, probabilityByStage);

  // Headline currency: most deals in scope (open-in-period + won-in-period);
  // ties break alphabetically so the choice is stable.
  const scopeCount = new Map<string, number>();
  for (const d of [...openInPeriod, ...wonInPeriod]) {
    scopeCount.set(d.currency, (scopeCount.get(d.currency) ?? 0) + 1);
  }
  const headlineCurrency =
    Array.from(scopeCount.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]?.[0] ??
    deals[0]?.currency ??
    "BDT";

  function sumByCurrency(list: DealRow[], pick: (d: DealRow) => number) {
    const map = new Map<string, number>();
    for (const d of list) {
      map.set(d.currency, (map.get(d.currency) ?? 0) + pick(d));
    }
    return map;
  }

  const expectedByCurrency = sumByCurrency(openInPeriod, (d) => Number(d.value) || 0);
  const weightedByCurrency = sumByCurrency(openInPeriod, weightedOf);
  const wonByCurrency = sumByCurrency(wonInPeriod, (d) => Number(d.value) || 0);
  const noDateByCurrency = new Map<string, { count: number; value: number }>();
  for (const d of openNoDate) {
    const entry = noDateByCurrency.get(d.currency) ?? { count: 0, value: 0 };
    entry.count += 1;
    entry.value += Number(d.value) || 0;
    noDateByCurrency.set(d.currency, entry);
  }

  const otherCurrencyNote = (
    map: Map<string, number>,
    noun: string,
  ): string | null => {
    const others = Array.from(map.entries()).filter(
      ([currency, value]) => currency !== headlineCurrency && value > 0,
    );
    if (!others.length) return null;
    return `Plus ${others
      .map(([currency, value]) => `${formatMoney(value, currency)} ${noun} in ${currency}`)
      .join(", ")}`;
  };

  const headlineNoDate = noDateByCurrency.get(headlineCurrency);
  const otherNoDateCount = Array.from(noDateByCurrency.entries())
    .filter(([currency]) => currency !== headlineCurrency)
    .reduce((sum, [, v]) => sum + v.count, 0);

  const expectedHintParts: string[] = [];
  if (headlineNoDate) {
    expectedHintParts.push(
      `Excludes ${headlineNoDate.count} open ${headlineNoDate.count === 1 ? "deal" : "deals"} worth ${formatMoney(headlineNoDate.value, headlineCurrency)} with no close date`,
    );
  }
  if (otherNoDateCount > 0) {
    expectedHintParts.push(
      `and ${otherNoDateCount} more no-date ${otherNoDateCount === 1 ? "deal" : "deals"} in other currencies`,
    );
  }
  const expectedOther = otherCurrencyNote(expectedByCurrency, "expected");
  if (expectedOther) expectedHintParts.push(expectedOther);

  // ---- Breakdown tables (per pipeline / salesperson, per currency). ----
  const pipelineRows = buildBreakdown(
    openInPeriod,
    wonInPeriod,
    (d) => d.pipeline_id,
    probabilityByStage,
    headlineCurrency,
  );
  const salespersonRows = buildBreakdown(
    openInPeriod,
    wonInPeriod,
    (d) => d.assigned_to ?? "unassigned",
    probabilityByStage,
    headlineCurrency,
  );

  // ---- Targets ----
  const anchorTarget = targets.find((t) => t.month === anchorKey) ?? null;
  const targetCurrency = anchorTarget?.currency ?? headlineCurrency;
  const wonForTargetCurrency = wonByCurrency.get(targetCurrency) ?? 0;
  const targetAmount = anchorTarget ? Number(anchorTarget.amount) || 0 : 0;
  const achievedPct =
    targetAmount > 0 ? (wonForTargetCurrency / targetAmount) * 100 : null;

  const rangeTargets = targets
    .filter((t) => range.months.includes(t.month))
    .sort((a, b) => a.month.localeCompare(b.month));
  const targetSumByCurrency = new Map<string, number>();
  for (const t of rangeTargets) {
    targetSumByCurrency.set(
      t.currency,
      (targetSumByCurrency.get(t.currency) ?? 0) + (Number(t.amount) || 0),
    );
  }

  const currencyOptions = Array.from(
    new Set([
      ...BASE_CURRENCIES,
      ...deals.map((d) => d.currency),
      ...targets.map((t) => t.currency),
    ]),
  ).sort();

  // ---- Open pipeline now + expected closing + win/loss (all from
  // the same real deal rows, via the shared sales maths). ----
  const todayISO = new Date().toISOString().slice(0, 10);
  const openPipelineRows = summarizeOpenPipeline(
    forecastDeals,
    probabilityByStage,
  );
  const openTotalsByCurrency = new Map<
    string,
    { openValue: number; weighted: number; count: number }
  >();
  for (const row of openPipelineRows) {
    const entry = openTotalsByCurrency.get(row.currency) ?? {
      openValue: 0,
      weighted: 0,
      count: 0,
    };
    entry.openValue += row.openValue;
    entry.weighted += row.weighted;
    entry.count += row.count;
    openTotalsByCurrency.set(row.currency, entry);
  }
  const closing = expectedClosing(forecastDeals, probabilityByStage, todayISO);
  const winLoss = winLossSummary(forecastDeals);

  const closingLine = (
    rows: { currency: string; count: number; value: number; weighted: number }[],
  ): string =>
    rows.length === 0
      ? "none scheduled"
      : rows
          .map(
            (row) =>
              `${row.count} deal${row.count === 1 ? "" : "s"} · ${formatMoney(row.value, row.currency)} expected · ${formatMoney(row.weighted, row.currency)} weighted (${row.currency})`,
          )
          .join(" · ");

  const shift = period === "month" ? 1 : period === "quarter" ? 3 : 12;
  const prevAnchor = addMonths(anchor.year, anchor.month, -shift);
  const nextAnchor = addMonths(anchor.year, anchor.month, shift);
  const nowDate = new Date();
  const thisMonthKey = monthKey(nowDate.getFullYear(), nowDate.getMonth() + 1);

  return (
    <div className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <LineChart size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Forecasting</h1>
        </div>
      </div>
      <p className={styles.summaryLine}>
        Expected and weighted revenue for {range.label}, calculated from the
        live pipeline — every assumption is stated below.
      </p>

      {params.saved === "target" ? (
        <div className={styles.notice}>Target saved for {monthLabel(anchorKey)}.</div>
      ) : null}
      {params.error === "target-failed" ? (
        <div className={styles.error}>
          That target could not be saved. If the Sales migration has not been
          run yet, targets stay unavailable until it is.
        </div>
      ) : null}
      {params.error === "invalid-target" ? (
        <div className={styles.error}>
          Enter a valid target amount (0 or more) and a 3-letter currency.
        </div>
      ) : null}

      <form method="get" className={styles.toolbar}>
        <label className={styles.field}>
          <span className={styles.label}>Period</span>
          <select name="period" defaultValue={period} className={styles.quietSelect}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Anchor month</span>
          <input
            type="month"
            name="anchor"
            defaultValue={anchorKey}
            className={styles.quietInput}
          />
        </label>
        <button type="submit" className={`${styles.btnPrimary} ${styles.btnSmall}`}>
          Apply
        </button>
        <Link
          className={styles.btnQuiet}
          href={`/control/sales/forecasting?period=${period}&anchor=${monthKey(prevAnchor.year, prevAnchor.month)}`}
        >
          ← Previous
        </Link>
        <Link
          className={styles.btnQuiet}
          href={`/control/sales/forecasting?period=${period}&anchor=${monthKey(nextAnchor.year, nextAnchor.month)}`}
        >
          Next →
        </Link>
        <Link
          className={styles.btnQuiet}
          href={`/control/sales/forecasting?period=${period}&anchor=${thisMonthKey}`}
        >
          This month
        </Link>
      </form>

      <p className={styles.summaryLine}>
        Expected revenue{" "}
        <strong>
          {formatMoney(expectedByCurrency.get(headlineCurrency) ?? 0, headlineCurrency)}
        </strong>{" "}
        (
        {expectedHintParts.length
          ? expectedHintParts.join(" · ")
          : "open deals closing in this period"}
        ) · Weighted{" "}
        <strong>
          {formatMoney(weightedByCurrency.get(headlineCurrency) ?? 0, headlineCurrency)}
        </strong>{" "}
        (
        {otherCurrencyNote(weightedByCurrency, "weighted") ??
          "value × stage probability"}
        ) · Won{" "}
        <strong>
          {formatMoney(wonByCurrency.get(headlineCurrency) ?? 0, headlineCurrency)}
        </strong>{" "}
        ({wonInPeriod.filter((d) => d.currency === headlineCurrency).length}{" "}
        won deals
        {otherCurrencyNote(wonByCurrency, "won") ? (
          <> · {otherCurrencyNote(wonByCurrency, "won")}</>
        ) : null}
        ) · <strong>{openInPeriod.length}</strong> open deals closing (
        {openNoDate.length} more without a close date excluded)
      </p>

      <div className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Open pipeline now</h2>
        <p className={styles.panelHint}>
          Every open deal in the workspace, whatever its close date —
          weighted means each deal counted at its stage&apos;s
          probability. Closing this month: {closingLine(closing.month)}.
          Closing this quarter: {closingLine(closing.quarter)}.
        </p>
        {openPipelineRows.length ? (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 200 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 90 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Pipeline
                    </span>
                  </th>
                  <th>Currency</th>
                  <th>Open value</th>
                  <th>Weighted</th>
                  <th>Deals</th>
                </tr>
              </thead>
              <tbody>
                {openPipelineRows.map((row) => (
                  <tr key={`${row.pipelineId}-${row.currency}`}>
                    <td className={styles.cellStrong}>
                      {pipelineName.get(row.pipelineId) ?? "Unknown pipeline"}
                    </td>
                    <td className={styles.cellMuted}>{row.currency}</td>
                    <td>{formatMoney(row.openValue, row.currency)}</td>
                    <td>{formatMoney(row.weighted, row.currency)}</td>
                    <td className={styles.cellMuted}>{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.cellMuted}>No open deals right now.</p>
        )}
        {openTotalsByCurrency.size > 0 && (
          <p className={styles.cellMuted} style={{ marginTop: 10 }}>
            Total open:{" "}
            {Array.from(openTotalsByCurrency.entries())
              .map(
                ([currency, totals]) =>
                  `${formatMoney(totals.openValue, currency)} open · ${formatMoney(totals.weighted, currency)} weighted · ${totals.count} deals (${currency})`,
              )
              .join(" · ")}
          </p>
        )}
      </div>

      <div className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Revenue by pipeline</h2>
        <p className={styles.panelHint}>
          Open and weighted values count deals expected to close in{" "}
          {range.label}; won counts deals won in the period. Each currency is
          shown on its own row — amounts are never combined across currencies.
        </p>
        {pipelineRows.length ? (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 200 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 140 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Pipeline
                    </span>
                  </th>
                  <th>Open value</th>
                  <th>Weighted</th>
                  <th>Won</th>
                  <th>Deals</th>
                </tr>
              </thead>
              <tbody>
                {pipelineRows.map((row) => (
                  <tr key={`${row.key}-${row.currency}`}>
                    <td className={styles.cellStrong}>
                      {pipelineName.get(row.key) ?? "Unknown pipeline"}
                    </td>
                    <td>{formatMoney(row.openValue, row.currency)}</td>
                    <td>{formatMoney(row.weighted, row.currency)}</td>
                    <td>{formatMoney(row.wonValue, row.currency)}</td>
                    <td className={styles.cellMuted}>
                      {row.openCount} open · {row.wonCount} won
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.cellMuted}>
            No deals are expected to close or were won in this period.
          </p>
        )}
      </div>

      <div className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Revenue by salesperson</h2>
        <p className={styles.panelHint}>
          Grouped by the member each deal is assigned to, per currency.
        </p>
        {salespersonRows.length ? (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 200 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 140 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Salesperson
                    </span>
                  </th>
                  <th>Open value</th>
                  <th>Weighted</th>
                  <th>Won</th>
                  <th>Deals</th>
                </tr>
              </thead>
              <tbody>
                {salespersonRows.map((row) => (
                  <tr key={`${row.key}-${row.currency}`}>
                    <td className={styles.cellStrong}>
                      {row.key === "unassigned"
                        ? "Unassigned"
                        : (ownerName.get(row.key) ?? "Team member")}
                    </td>
                    <td>{formatMoney(row.openValue, row.currency)}</td>
                    <td>{formatMoney(row.weighted, row.currency)}</td>
                    <td>{formatMoney(row.wonValue, row.currency)}</td>
                    <td className={styles.cellMuted}>
                      {row.openCount} open · {row.wonCount} won
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.cellMuted}>
            No deals are expected to close or were won in this period.
          </p>
        )}
      </div>

      <div className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Win / loss · all time</h2>
        <p className={styles.panelHint}>
          Every deal currently marked won or lost, across all periods.
          Win rate = won ÷ (won + lost). Averages and values are per
          currency — never combined.
        </p>
        {winLoss.byCurrency.length ? (
          <>
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 80 }} />
                  <col style={{ minWidth: 80 }} />
                  <col style={{ minWidth: 100 }} />
                  <col style={{ minWidth: 120 }} />
                  <col style={{ minWidth: 120 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th>Won</th>
                    <th>Lost</th>
                    <th>Win rate</th>
                    <th>Avg won value</th>
                    <th>Avg lost value</th>
                  </tr>
                </thead>
                <tbody>
                  {winLoss.byCurrency.map((row) => (
                    <tr key={row.currency}>
                      <td className={styles.cellStrong}>{row.currency}</td>
                      <td>{row.wonCount}</td>
                      <td>{row.lostCount}</td>
                      <td>
                        {row.winRate === null
                          ? "—"
                          : `${row.winRate.toFixed(1)}%`}
                      </td>
                      <td>
                        {row.avgWonValue === null
                          ? "—"
                          : formatMoney(row.avgWonValue, row.currency)}
                      </td>
                      <td>
                        {row.avgLostValue === null
                          ? "—"
                          : formatMoney(row.avgLostValue, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {winLoss.lostReasons.length > 0 && (
              <>
                <h3 className={styles.plainSectionTitle} style={{ marginTop: 18 }}>
                  Why deals were lost
                </h3>
                <div className={styles.dbWrap}>
                  <table className={styles.dbTable}>
                    <colgroup>
                      <col style={{ minWidth: 200 }} />
                      <col style={{ minWidth: 90 }} />
                      <col style={{ minWidth: 130 }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Reason</th>
                        <th>Deals</th>
                        <th>Value lost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {winLoss.lostReasons.map((row) => (
                        <tr key={`${row.reason}-${row.currency}`}>
                          <td className={styles.cellStrong}>
                            {row.reason}{" "}
                            <span className={styles.cellMuted}>
                              ({row.currency})
                            </span>
                          </td>
                          <td>{row.count}</td>
                          <td>{formatMoney(row.value, row.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        ) : (
          <p className={styles.cellMuted}>
            No deals have been won or lost yet.
          </p>
        )}
      </div>

      <div className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>
          {period === "month"
            ? `Sales target · ${monthLabel(anchorKey)}`
            : `Sales targets · ${range.label}`}
        </h2>
        {!targetsAvailable ? (
          <>
            <div className={styles.notice}>
              Sales targets arrive with the Sales migration
              (20261207002000_sales.sql). Run it to set monthly targets — the
              rest of this forecast already works from your live deals.
            </div>
            <form className={styles.form} style={{ marginTop: 16 }}>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Target amount</span>
                  <input className={styles.input} type="number" disabled placeholder="0" />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Currency</span>
                  <select className={styles.select} disabled>
                    <option>{headlineCurrency}</option>
                  </select>
                </label>
              </div>
              <div>
                <button
                  type="button"
                  className={`${styles.btnPrimary} ${styles.btnSmall}`}
                  disabled
                >
                  Save target
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            {period === "month" ? (
              <>
                {anchorTarget ? (
                  <>
                    <p className={styles.panelHint}>
                      Won {formatMoney(wonForTargetCurrency, targetCurrency)}{" "}
                      of the {formatMoney(targetAmount, targetCurrency)} target
                      for {monthLabel(anchorKey)}.
                    </p>
                    <div className={styles.progressTrack}>
                      <div
                        className={styles.progressFill}
                        style={{
                          width: `${Math.min(100, Math.max(0, achievedPct ?? 0))}%`,
                        }}
                      />
                    </div>
                    <p className={styles.cellMuted} style={{ marginTop: 8 }}>
                      {achievedPct !== null
                        ? `${achievedPct.toFixed(1)}% of target achieved`
                        : "Set a target above zero to track progress."}
                    </p>
                  </>
                ) : (
                  <p className={styles.panelHint}>
                    No target set for {monthLabel(anchorKey)} yet. Won so far:{" "}
                    {formatMoney(
                      wonByCurrency.get(headlineCurrency) ?? 0,
                      headlineCurrency,
                    )}
                    .
                  </p>
                )}
              </>
            ) : (
              <>
                {rangeTargets.length ? (
                  <>
                    <div className={styles.dbWrap}>
                      <table className={styles.dbTable}>
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Target</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rangeTargets.map((t) => (
                            <tr key={`${t.month}-${t.currency}`}>
                              <td className={styles.cellStrong}>
                                {monthLabel(t.month)}
                              </td>
                              <td>
                                {formatMoney(Number(t.amount) || 0, t.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className={styles.cellMuted} style={{ marginTop: 10 }}>
                      Total target:{" "}
                      {Array.from(targetSumByCurrency.entries())
                        .map(([currency, sum]) => formatMoney(sum, currency))
                        .join(" · ")}
                    </p>
                  </>
                ) : (
                  <p className={styles.panelHint}>
                    No monthly targets are set inside {range.label}.
                  </p>
                )}
                <p className={styles.panelHint}>
                  The form below sets the target for the anchor month,{" "}
                  {monthLabel(anchorKey)}.
                </p>
              </>
            )}

            <form action={upsertTarget} className={styles.form} style={{ marginTop: 16 }}>
              <input type="hidden" name="month" value={anchorKey} />
              <input type="hidden" name="period" value={period} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>
                    Target for {shortMonthLabel(anchorKey)}
                  </span>
                  <input
                    className={styles.input}
                    type="number"
                    name="amount"
                    min="0"
                    step="0.01"
                    required
                    defaultValue={anchorTarget ? Number(anchorTarget.amount) || 0 : ""}
                    placeholder="e.g. 50000"
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Currency</span>
                  <select
                    className={styles.select}
                    name="currency"
                    defaultValue={targetCurrency}
                  >
                    {currencyOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div>
                <button
                  type="submit"
                  className={`${styles.btnPrimary} ${styles.btnSmall}`}
                >
                  {anchorTarget ? "Update target" : "Set target"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      <div className={styles.notice}>
        <strong>How this forecast is calculated.</strong> Weighted revenue =
        deal value × its stage&apos;s probability. Expected revenue only
        counts open deals whose expected close date falls inside the selected
        period; open deals without a close date are excluded and counted in
        the summary above. Won timing uses the last-updated date; Tram
        Control does not yet store a separate close timestamp. Amounts are
        never combined across currencies — the summary uses the headline
        currency ({headlineCurrency}, the one with the most deals in scope)
        and the tables break every figure down per currency.
      </div>
    </div>
  );
}
