import { describe, expect, it } from "vitest";
import {
  expectedClosing,
  lostReasonLabel,
  parseLostReason,
  summarizeOpenPipeline,
  weightedValue,
  winLossSummary,
  type ForecastDeal,
} from "./sales";

function deal(partial: Partial<ForecastDeal>): ForecastDeal {
  return {
    value: 0,
    currency: "EUR",
    status: "open",
    pipeline_id: "p1",
    stage_id: "s1",
    expected_close_date: null,
    lost_reason: null,
    ...partial,
  };
}

describe("lost reasons", () => {
  it("matches list entries case-insensitively and trims", () => {
    expect(parseLostReason("price")).toBe("Price");
    expect(parseLostReason("  Chose Competitor ")).toBe("Chose competitor");
    expect(parseLostReason("BUDGET CUT")).toBe("Budget cut");
  });

  it("returns null for blank and off-list values", () => {
    expect(parseLostReason(null)).toBeNull();
    expect(parseLostReason("")).toBeNull();
    expect(parseLostReason("they ghosted us")).toBeNull();
  });

  it("labels legacy free text as itself and blanks as no-reason", () => {
    expect(lostReasonLabel("price")).toBe("Price");
    expect(lostReasonLabel("went with a cousin")).toBe("went with a cousin");
    expect(lostReasonLabel(null)).toBe("No reason recorded");
    expect(lostReasonLabel("   ")).toBe("No reason recorded");
  });
});

describe("weightedValue", () => {
  it("applies the stage probability and clamps it to 0–100", () => {
    expect(weightedValue(1000, 25)).toBe(250);
    expect(weightedValue(1000, 0)).toBe(0);
    expect(weightedValue(1000, 140)).toBe(1000);
    expect(weightedValue(1000, -5)).toBe(0);
  });
});

describe("summarizeOpenPipeline", () => {
  it("groups open deals by pipeline and currency with weighting", () => {
    const prob = new Map([
      ["s1", 50],
      ["s2", 10],
    ]);
    const rows = summarizeOpenPipeline(
      [
        deal({ value: 1000, stage_id: "s1" }),
        deal({ value: 500, stage_id: "s2" }),
        deal({ value: 2000, currency: "USD", stage_id: "s1" }),
        deal({ value: 700, pipeline_id: "p2", stage_id: "s1" }),
        deal({ value: 9999, status: "won", stage_id: "s1" }),
      ],
      prob,
    );
    expect(rows).toEqual([
      { pipelineId: "p1", currency: "EUR", openValue: 1500, weighted: 550, count: 2 },
      { pipelineId: "p2", currency: "EUR", openValue: 700, weighted: 350, count: 1 },
      { pipelineId: "p1", currency: "USD", openValue: 2000, weighted: 1000, count: 1 },
    ]);
  });

  it("treats string values and missing stages defensively", () => {
    const rows = summarizeOpenPipeline(
      [deal({ value: "300", stage_id: "unknown-stage" })],
      new Map(),
    );
    expect(rows).toEqual([
      { pipelineId: "p1", currency: "EUR", openValue: 300, weighted: 0, count: 1 },
    ]);
  });
});

describe("expectedClosing", () => {
  const prob = new Map([["s1", 50]]);
  const deals = [
    deal({ value: 1000, expected_close_date: "2026-12-05" }), // this month + quarter
    deal({ value: 2000, expected_close_date: "2026-11-30" }), // this quarter only (Q4)
    deal({ value: 4000, expected_close_date: "2027-01-15" }), // neither
    deal({ value: 8000, expected_close_date: null }), // no date — excluded
    deal({ value: 16000, status: "won", expected_close_date: "2026-12-05" }), // not open
  ];

  it("counts month and quarter windows per currency with weighting", () => {
    const result = expectedClosing(deals, prob, "2026-12-10");
    expect(result.month).toEqual([
      { currency: "EUR", count: 1, value: 1000, weighted: 500 },
    ]);
    expect(result.quarter).toEqual([
      { currency: "EUR", count: 2, value: 3000, weighted: 1500 },
    ]);
  });

  it("handles the December quarter rollover", () => {
    const result = expectedClosing(
      [deal({ value: 100, expected_close_date: "2026-12-31" })],
      prob,
      "2026-12-01",
    );
    expect(result.quarter[0]?.count).toBe(1);
  });
});

describe("winLossSummary", () => {
  it("computes counts, win rate and averages per currency", () => {
    const summary = winLossSummary([
      deal({ status: "won", value: 1000 }),
      deal({ status: "won", value: 3000 }),
      deal({ status: "lost", value: 2000, lost_reason: "Price" }),
      deal({ status: "open", value: 5000 }),
      deal({ status: "lost", value: 500, currency: "USD", lost_reason: null }),
    ]);
    expect(summary.byCurrency).toEqual([
      {
        currency: "EUR",
        wonCount: 2,
        lostCount: 1,
        winRate: (2 / 3) * 100,
        avgWonValue: 2000,
        avgLostValue: 2000,
      },
      {
        currency: "USD",
        wonCount: 0,
        lostCount: 1,
        winRate: 0,
        avgWonValue: null,
        avgLostValue: 500,
      },
    ]);
  });

  it("breaks lost reasons down with the no-reason bucket", () => {
    const summary = winLossSummary([
      deal({ status: "lost", value: 100, lost_reason: "price" }),
      deal({ status: "lost", value: 300, lost_reason: "Price" }),
      deal({ status: "lost", value: 50, lost_reason: null }),
    ]);
    expect(summary.lostReasons).toEqual([
      { reason: "Price", currency: "EUR", count: 2, value: 400 },
      { reason: "No reason recorded", currency: "EUR", count: 1, value: 50 },
    ]);
  });

  it("returns an empty summary when nothing has closed", () => {
    const summary = winLossSummary([deal({ status: "open", value: 10 })]);
    expect(summary.byCurrency).toEqual([]);
    expect(summary.lostReasons).toEqual([]);
  });
});
