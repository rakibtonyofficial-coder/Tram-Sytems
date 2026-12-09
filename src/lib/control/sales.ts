// Sales maths and shared sales vocabulary — pure functions, no
// database access, so the board, the deal page and the forecasting
// page all compute (and label) things the same way, and the maths
// is unit-tested (sales.test.ts).

// ----------------------------------------------------------------
// Lost reasons
// ----------------------------------------------------------------

/** The fixed list a deal can be lost for. Stored verbatim in
 *  deals.lost_reason; deals.lost_note carries the free-text detail. */
export const LOST_REASONS = [
  "Price",
  "Timing",
  "Chose competitor",
  "No response",
  "Not a fit",
  "Budget cut",
  "Other",
] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export const NO_LOST_REASON_LABEL = "No reason recorded";

/** Returns the canonical list entry for a stored/submitted value,
 *  or null when it matches nothing on the list (blank, or legacy
 *  free text written before the fixed list existed). */
export function parseLostReason(raw: string | null | undefined): LostReason | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;
  for (const reason of LOST_REASONS) {
    if (reason.toLowerCase() === normalized) return reason;
  }
  return null;
}

/** Display label for a stored lost reason: the canonical list entry
 *  when it matches, the stored text itself for legacy free-text
 *  reasons (never silently rewritten), or the no-reason label. */
export function lostReasonLabel(raw: string | null | undefined): string {
  const parsed = parseLostReason(raw);
  if (parsed) return parsed;
  const trimmed = (raw ?? "").trim();
  return trimmed.length > 0 ? trimmed : NO_LOST_REASON_LABEL;
}

// ----------------------------------------------------------------
// Forecast maths
// ----------------------------------------------------------------

/** The deal fields the forecast maths needs. `value` is in MAJOR
 *  units (deals.value is numeric major, not cents). Dates are
 *  YYYY-MM-DD strings, which compare correctly lexicographically. */
export type ForecastDeal = {
  value: number | string | null;
  currency: string | null;
  status: string;
  pipeline_id: string;
  stage_id: string;
  expected_close_date: string | null;
  lost_reason?: string | null;
};

function dealValue(deal: ForecastDeal): number {
  const value = Number(deal.value ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function dealCurrency(deal: ForecastDeal): string {
  return deal.currency ?? "BDT";
}

export function weightedValue(value: number, probability: number): number {
  const p = Math.min(100, Math.max(0, probability));
  return (value * p) / 100;
}

export type OpenPipelineRow = {
  pipelineId: string;
  currency: string;
  openValue: number;
  weighted: number;
  count: number;
};

/** All OPEN deals grouped by pipeline AND currency — amounts in
 *  different currencies are never merged into one figure. */
export function summarizeOpenPipeline(
  deals: ForecastDeal[],
  probabilityByStage: Map<string, number>,
): OpenPipelineRow[] {
  const rows = new Map<string, OpenPipelineRow>();
  for (const deal of deals) {
    if (deal.status !== "open") continue;
    const currency = dealCurrency(deal);
    const key = `${deal.pipeline_id}|${currency}`;
    const row = rows.get(key) ?? {
      pipelineId: deal.pipeline_id,
      currency,
      openValue: 0,
      weighted: 0,
      count: 0,
    };
    const value = dealValue(deal);
    row.openValue += value;
    row.weighted += weightedValue(
      value,
      probabilityByStage.get(deal.stage_id) ?? 0,
    );
    row.count += 1;
    rows.set(key, row);
  }
  return Array.from(rows.values()).sort(
    (a, b) =>
      a.currency.localeCompare(b.currency) || b.openValue - a.openValue,
  );
}

export type CurrencyTotals = {
  currency: string;
  count: number;
  value: number;
  weighted: number;
};

function totalsByCurrency(deals: ForecastDeal[]): CurrencyTotals[] {
  const rows = new Map<string, CurrencyTotals>();
  for (const deal of deals) {
    const currency = dealCurrency(deal);
    const row = rows.get(currency) ?? {
      currency,
      count: 0,
      value: 0,
      weighted: 0,
    };
    row.count += 1;
    row.value += dealValue(deal);
    rows.set(currency, row);
  }
  return Array.from(rows.values()).sort((a, b) =>
    a.currency.localeCompare(b.currency),
  );
}

function monthWindow(today: string): { start: string; endExclusive: string } {
  const [year, month] = today.split("-").map(Number);
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const end =
    month === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, endExclusive: end };
}

function quarterWindow(today: string): { start: string; endExclusive: string } {
  const [year, month] = today.split("-").map(Number);
  const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const start = `${year}-${String(startMonth).padStart(2, "0")}-01`;
  const end =
    startMonth === 10
      ? `${year + 1}-01-01`
      : `${year}-${String(startMonth + 3).padStart(2, "0")}-01`;
  return { start, endExclusive: end };
}

export type ExpectedClosing = {
  month: CurrencyTotals[];
  quarter: CurrencyTotals[];
};

/** Open deals whose expected close date falls in the current
 *  calendar month / quarter (relative to `today`, YYYY-MM-DD),
 *  per currency, with stage-probability weighting. Open deals with
 *  no close date are not counted here — callers disclose them. */
export function expectedClosing(
  deals: ForecastDeal[],
  probabilityByStage: Map<string, number>,
  today: string,
): ExpectedClosing {
  const month = monthWindow(today);
  const quarter = quarterWindow(today);
  const inWindow = (
    deal: ForecastDeal,
    window: { start: string; endExclusive: string },
  ) =>
    deal.status === "open" &&
    deal.expected_close_date !== null &&
    deal.expected_close_date >= window.start &&
    deal.expected_close_date < window.endExclusive;

  const withWeighted = (list: ForecastDeal[]): CurrencyTotals[] => {
    const rows = totalsByCurrency(list);
    const weightedByCurrencyMap = new Map<string, number>();
    for (const deal of list) {
      const currency = dealCurrency(deal);
      weightedByCurrencyMap.set(
        currency,
        (weightedByCurrencyMap.get(currency) ?? 0) +
          weightedValue(
            dealValue(deal),
            probabilityByStage.get(deal.stage_id) ?? 0,
          ),
      );
    }
    for (const row of rows) {
      row.weighted = weightedByCurrencyMap.get(row.currency) ?? 0;
    }
    return rows;
  };

  return {
    month: withWeighted(deals.filter((d) => inWindow(d, month))),
    quarter: withWeighted(deals.filter((d) => inWindow(d, quarter))),
  };
}

// ----------------------------------------------------------------
// Win / loss
// ----------------------------------------------------------------

export type WinLossRow = {
  currency: string;
  wonCount: number;
  lostCount: number;
  /** won / (won + lost) as a percentage, null when nothing closed. */
  winRate: number | null;
  avgWonValue: number | null;
  avgLostValue: number | null;
};

export type LostReasonRow = {
  reason: string;
  currency: string;
  count: number;
  value: number;
};

export type WinLossSummary = {
  byCurrency: WinLossRow[];
  lostReasons: LostReasonRow[];
};

/** All-time win/loss picture from real deal rows. Money figures are
 *  per currency; win rate is a pure count ratio, so it is safe to
 *  show per currency row alongside the counts it came from. */
export function winLossSummary(deals: ForecastDeal[]): WinLossSummary {
  const byCurrencyMap = new Map<
    string,
    { wonCount: number; lostCount: number; wonValue: number; lostValue: number }
  >();
  const reasonMap = new Map<string, LostReasonRow>();

  for (const deal of deals) {
    if (deal.status !== "won" && deal.status !== "lost") continue;
    const currency = dealCurrency(deal);
    const entry = byCurrencyMap.get(currency) ?? {
      wonCount: 0,
      lostCount: 0,
      wonValue: 0,
      lostValue: 0,
    };
    const value = dealValue(deal);
    if (deal.status === "won") {
      entry.wonCount += 1;
      entry.wonValue += value;
    } else {
      entry.lostCount += 1;
      entry.lostValue += value;
      const reason = lostReasonLabel(deal.lost_reason);
      const key = `${reason}|${currency}`;
      const row = reasonMap.get(key) ?? { reason, currency, count: 0, value: 0 };
      row.count += 1;
      row.value += value;
      reasonMap.set(key, row);
    }
    byCurrencyMap.set(currency, entry);
  }

  const byCurrency = Array.from(byCurrencyMap.entries())
    .map(([currency, entry]) => {
      const closed = entry.wonCount + entry.lostCount;
      return {
        currency,
        wonCount: entry.wonCount,
        lostCount: entry.lostCount,
        winRate: closed > 0 ? (entry.wonCount / closed) * 100 : null,
        avgWonValue:
          entry.wonCount > 0 ? entry.wonValue / entry.wonCount : null,
        avgLostValue:
          entry.lostCount > 0 ? entry.lostValue / entry.lostCount : null,
      };
    })
    .sort((a, b) => a.currency.localeCompare(b.currency));

  const lostReasons = Array.from(reasonMap.values()).sort(
    (a, b) =>
      a.currency.localeCompare(b.currency) ||
      b.count - a.count ||
      a.reason.localeCompare(b.reason),
  );

  return { byCurrency, lostReasons };
}
