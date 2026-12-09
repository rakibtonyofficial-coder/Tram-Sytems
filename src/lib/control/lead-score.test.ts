import { describe, expect, it } from "vitest";
import {
  leadScoreBand,
  scoreLead,
  type LeadScoreSignals,
} from "./lead-score";

const NOW = new Date("2026-12-10T00:00:00.000Z");

function signals(overrides: Partial<LeadScoreSignals> = {}): LeadScoreSignals {
  return {
    email: null,
    phone: null,
    companyId: null,
    source: null,
    jobTitle: null,
    activityCount: 0,
    hasOpenFollowUp: false,
    lastActivityAt: null,
    lastContactedAt: null,
    openDealCount: 0,
    openDealValueMajor: 0,
    wonDealCount: 0,
    budget: null,
    ...overrides,
  };
}

describe("scoreLead", () => {
  it("scores a bare name-only lead at 0 with no reasons", () => {
    const result = scoreLead(signals(), NOW);
    expect(result.score).toBe(0);
    expect(result.reasons).toEqual([]);
  });

  it("adds reachability points for email, phone, company, source, title", () => {
    const result = scoreLead(
      signals({
        email: "a@example.com",
        phone: "+880 1700 000000",
        companyId: "company-1",
        source: "website",
        jobTitle: "Owner",
      }),
      NOW
    );
    expect(result.score).toBe(45);
    expect(result.reasons.map((r) => r.points)).toEqual([15, 10, 10, 5, 5]);
  });

  it("tiers activity points at 1 / 3 / 6 activities", () => {
    expect(scoreLead(signals({ activityCount: 1 }), NOW).score).toBe(5);
    expect(scoreLead(signals({ activityCount: 3 }), NOW).score).toBe(10);
    expect(scoreLead(signals({ activityCount: 6 }), NOW).score).toBe(15);
    expect(scoreLead(signals({ activityCount: 40 }), NOW).score).toBe(15);
  });

  it("rewards recency: 30 days full, 90 days partial, older nothing", () => {
    const recent = scoreLead(
      signals({ lastActivityAt: "2026-12-01T00:00:00.000Z" }),
      NOW
    );
    expect(recent.score).toBe(10);

    const stale = scoreLead(
      signals({ lastContactedAt: "2026-10-01T00:00:00.000Z" }),
      NOW
    );
    expect(stale.score).toBe(5);

    const ancient = scoreLead(
      signals({ lastActivityAt: "2026-01-01T00:00:00.000Z" }),
      NOW
    );
    expect(ancient.score).toBe(0);
  });

  it("uses the most recent of activity / contacted timestamps", () => {
    const result = scoreLead(
      signals({
        lastActivityAt: "2026-01-01T00:00:00.000Z",
        lastContactedAt: "2026-12-09T00:00:00.000Z",
      }),
      NOW
    );
    expect(result.score).toBe(10);
  });

  it("scores pipeline signals with deal-value bands", () => {
    expect(
      scoreLead(signals({ openDealCount: 1, openDealValueMajor: 500 }), NOW)
        .score
    ).toBe(15);
    expect(
      scoreLead(signals({ openDealCount: 2, openDealValueMajor: 5_000 }), NOW)
        .score
    ).toBe(20);
    expect(
      scoreLead(signals({ openDealCount: 1, openDealValueMajor: 25_000 }), NOW)
        .score
    ).toBe(25);
    // Deal value counts for nothing without an open deal.
    expect(scoreLead(signals({ openDealValueMajor: 25_000 }), NOW).score).toBe(
      0
    );
  });

  it("rewards follow-ups, past wins and a stated budget", () => {
    const result = scoreLead(
      signals({ hasOpenFollowUp: true, wonDealCount: 1, budget: 2000 }),
      NOW
    );
    expect(result.score).toBe(25);
  });

  it("clamps a maximally engaged lead at 100", () => {
    const result = scoreLead(
      signals({
        email: "a@example.com",
        phone: "123",
        companyId: "c1",
        source: "referral",
        jobTitle: "CEO",
        activityCount: 12,
        hasOpenFollowUp: true,
        lastActivityAt: "2026-12-10T00:00:00.000Z",
        openDealCount: 3,
        openDealValueMajor: 50_000,
        wonDealCount: 2,
        budget: 10_000,
      }),
      NOW
    );
    expect(result.score).toBe(100);
    expect(result.reasons.length).toBeGreaterThan(5);
    // Reasons come back strongest first.
    const points = result.reasons.map((r) => r.points);
    expect(points).toEqual([...points].sort((a, b) => b - a));
  });

  it("ignores blank strings and a zero budget", () => {
    const result = scoreLead(
      signals({ email: "  ", phone: "", source: " ", budget: 0 }),
      NOW
    );
    expect(result.score).toBe(0);
  });
});

describe("leadScoreBand", () => {
  it("bands scores hot / warm / cold", () => {
    expect(leadScoreBand(100)).toBe("hot");
    expect(leadScoreBand(70)).toBe("hot");
    expect(leadScoreBand(69)).toBe("warm");
    expect(leadScoreBand(40)).toBe("warm");
    expect(leadScoreBand(39)).toBe("cold");
    expect(leadScoreBand(0)).toBe("cold");
  });
});
