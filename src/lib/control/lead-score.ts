/**
 * Rule-based lead scoring, computed on read from real signals.
 *
 * There is deliberately NO stored score here: the number is derived
 * every time it is shown (contact page, contacts/leads lists) from the
 * contact's actual profile completeness, engagement and pipeline
 * state, so it can never drift out of sync with the data. (The legacy
 * `contacts.lead_score` column is a separate, manually edited value
 * and is left untouched.)
 *
 * Weights (max 100) — chosen so a bare name-only lead scores near 0
 * and a fully engaged, deal-carrying lead scores near 100:
 *
 *   Reachability & identity (45)
 *     email present ............ +15
 *     phone present ............ +10
 *     linked to a company ...... +10
 *     source known ............. + 5
 *     job title present ........ + 5
 *   Engagement (35)
 *     activities logged ........ +5 (1) / +10 (3+) / +15 (6+)
 *     open follow-up scheduled . +10
 *     active in last 30 days ... +10  (90 days: +5)
 *   Pipeline & intent (20+)
 *     has an open deal ......... +15
 *     open deal value .......... +5 (>= 1,000) / +10 (>= 10,000)
 *     has won a deal before .... +10
 *     budget stated ............ + 5
 *
 * The total is clamped to 0–100; every contributing rule returns a
 * human-readable reason so the UI can explain the number.
 */

export type LeadScoreSignals = {
  email: string | null;
  phone: string | null;
  companyId: string | null;
  source: string | null;
  jobTitle: string | null;
  /** Number of activities logged against the contact. */
  activityCount: number;
  /** An incomplete follow-up (or other due) activity exists. */
  hasOpenFollowUp: boolean;
  /** Most recent activity timestamp (ISO), if any. */
  lastActivityAt: string | null;
  /** contacts.last_contacted_at (ISO), if ever logged. */
  lastContactedAt: string | null;
  openDealCount: number;
  /** Sum of open deal values, in major currency units. */
  openDealValueMajor: number;
  wonDealCount: number;
  /** Stated budget from the lead-depth fields, if any. */
  budget: number | null;
};

export type LeadScoreReason = {
  label: string;
  points: number;
};

export type LeadScore = {
  score: number;
  reasons: LeadScoreReason[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function scoreLead(
  signals: LeadScoreSignals,
  now: Date = new Date()
): LeadScore {
  const reasons: LeadScoreReason[] = [];
  const add = (points: number, label: string) => {
    if (points > 0) reasons.push({ label, points });
  };

  // --- Reachability & identity --------------------------------------
  if (signals.email?.trim()) add(15, "Has an email address");
  if (signals.phone?.trim()) add(10, "Has a phone number");
  if (signals.companyId) add(10, "Linked to a company");
  if (signals.source?.trim()) add(5, `Source known (${signals.source.trim()})`);
  if (signals.jobTitle?.trim()) add(5, "Job title recorded");

  // --- Engagement ----------------------------------------------------
  if (signals.activityCount >= 6) {
    add(15, `${signals.activityCount} activities logged`);
  } else if (signals.activityCount >= 3) {
    add(10, `${signals.activityCount} activities logged`);
  } else if (signals.activityCount >= 1) {
    add(5, "Has logged activity");
  }
  if (signals.hasOpenFollowUp) add(10, "Follow-up scheduled");

  const lastTouch = [signals.lastActivityAt, signals.lastContactedAt]
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter((time) => Number.isFinite(time))
    .sort((a, b) => b - a)[0];
  if (lastTouch !== undefined) {
    const ageDays = (now.getTime() - lastTouch) / DAY_MS;
    if (ageDays <= 30) add(10, "Active in the last 30 days");
    else if (ageDays <= 90) add(5, "Active in the last 90 days");
  }

  // --- Pipeline & intent ---------------------------------------------
  if (signals.openDealCount > 0) {
    add(
      15,
      signals.openDealCount === 1
        ? "Has an open deal"
        : `Has ${signals.openDealCount} open deals`
    );
    if (signals.openDealValueMajor >= 10_000) {
      add(10, "Open deal value over 10,000");
    } else if (signals.openDealValueMajor >= 1_000) {
      add(5, "Open deal value over 1,000");
    }
  }
  if (signals.wonDealCount > 0) add(10, "Has bought before (won deal)");
  if (signals.budget !== null && signals.budget > 0) {
    add(5, "Budget stated");
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      reasons.reduce((sum, reason) => sum + reason.points, 0)
    )
  );
  reasons.sort((a, b) => b.points - a.points);
  return { score, reasons };
}

/** Badge tone for a computed score: hot / warm / cold. */
export function leadScoreBand(score: number): "hot" | "warm" | "cold" {
  if (score >= 70) return "hot";
  if (score >= 40) return "warm";
  return "cold";
}
