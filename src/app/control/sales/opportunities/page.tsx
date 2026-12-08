import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  Briefcase,
  Building2,
  CalendarDays,
  CircleDot,
  Flag,
  Gauge,
  GitBranch,
  TrendingUp,
  User,
  Wallet,
} from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Deals are read with select("*") on purpose: priority / source /
// lost_reason arrive with the sales migration, and reading defensively
// (defaults below) keeps this page working before it runs.
type DealRow = {
  id: string;
  pipeline_id: string;
  stage_id: string;
  contact_id: string | null;
  company_id: string | null;
  title: string;
  value: number | string | null;
  currency: string | null;
  status: string;
  expected_close_date: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
  priority?: string | null;
  source?: string | null;
  lost_reason?: string | null;
};

type PipelineRow = {
  id: string;
  name: string;
};

type StageRow = {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
  color?: string | null;
};

type ContactRow = {
  id: string;
  first_name: string;
  last_name: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
};

type MemberOption = {
  id: string;
  name: string;
};

const DEAL_STATUSES = ["open", "won", "lost"] as const;
const DEAL_PRIORITIES = ["low", "medium", "high"] as const;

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

function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function todayString(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function currencyOf(deal: DealRow): string {
  return deal.currency?.trim() || "BDT";
}

function priorityOf(deal: DealRow): string {
  return deal.priority === "high" || deal.priority === "low"
    ? deal.priority
    : "medium";
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "won":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "lost":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return `${styles.badge} ${styles.badgePurple}`;
  }
}

function stageBadgeClass(color: string | null | undefined): string {
  switch (color) {
    case "green":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "amber":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "red":
      return `${styles.badge} ${styles.badgeRed}`;
    case "neutral":
      return styles.badge;
    default:
      return `${styles.badge} ${styles.badgePurple}`;
  }
}

function priorityBadge(priority: string): { label: string; cls: string } {
  switch (priority) {
    case "high":
      return { label: "High", cls: `${styles.badge} ${styles.badgeRed}` };
    case "low":
      return { label: "Low", cls: styles.badge };
    default:
      return { label: "Medium", cls: `${styles.badge} ${styles.badgeAmber}` };
  }
}

// Sum deal values per currency. Currencies are never merged — money in
// different currencies is reported side by side, never added together.
function sumByCurrency(
  deals: DealRow[],
  include: (deal: DealRow) => boolean,
  weight?: (deal: DealRow) => number,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const deal of deals) {
    if (!include(deal)) continue;
    const currency = currencyOf(deal);
    const add = Number(deal.value ?? 0) * (weight ? weight(deal) : 1);
    totals.set(currency, (totals.get(currency) ?? 0) + add);
  }
  return totals;
}

function pickHeadline(
  totals: Map<string, number>,
  preferred: string,
): string | null {
  if (totals.size === 0) return null;
  if (totals.has(preferred)) return preferred;
  let best: string | null = null;
  let bestValue = -Infinity;
  for (const [currency, value] of totals) {
    if (value > bestValue) {
      bestValue = value;
      best = currency;
    }
  }
  return best;
}

function othersHint(
  totals: Map<string, number>,
  headline: string | null,
): string | null {
  const parts: string[] = [];
  for (const [currency, value] of totals) {
    if (currency !== headline) {
      parts.push(`plus ${formatMoney(value, currency)}`);
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

function MoneyStat({
  label,
  totals,
  preferred,
  emptyHint,
  fallbackHint,
}: {
  label: string;
  totals: Map<string, number>;
  preferred: string;
  emptyHint: string;
  fallbackHint: string;
}) {
  const headline = pickHeadline(totals, preferred);
  const others = headline ? othersHint(totals, headline) : null;
  return (
    <span>
      {label}{" "}
      <strong>
        {headline ? formatMoney(totals.get(headline) ?? 0, headline) : "—"}
      </strong>
      {others ? <> {others}</> : null}
      {!headline ? <> · {emptyHint}</> : null}
      {headline && !others ? <> ({fallbackHint})</> : null}
    </span>
  );
}

async function loadMembers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string,
): Promise<MemberOption[]> {
  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const userIds = (memberRows ?? []).map((row) => row.user_id as string);
  if (userIds.length === 0) return [];

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", userIds);

  const nameById = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    nameById.set(
      profile.id as string,
      (profile.full_name as string | null)?.trim() || "Team member",
    );
  }

  return userIds.map((id) => ({ id, name: nameById.get(id) ?? "Team member" }));
}

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{
    pipeline?: string;
    stage?: string;
    owner?: string;
    status?: string;
    priority?: string;
    q?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const [{ data: dealData }, { data: pipelineData }, { data: stageData }, members] =
    await Promise.all([
      supabase
        .from("deals")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("pipelines")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("is_default", { ascending: false })
        .order("position", { ascending: true }),
      supabase
        .from("pipeline_stages")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true }),
      loadMembers(supabase, workspaceId),
    ]);

  const deals = (dealData ?? []) as DealRow[];
  const pipelines = (pipelineData ?? []) as PipelineRow[];
  const stages = (stageData ?? []) as StageRow[];

  const pipelineById = new Map(pipelines.map((p) => [p.id, p]));
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));

  // Resolve contact and company names for the listed deals (batched).
  const contactIds = Array.from(
    new Set(deals.map((deal) => deal.contact_id).filter(Boolean)),
  ) as string[];
  const companyIds = Array.from(
    new Set(deals.map((deal) => deal.company_id).filter(Boolean)),
  ) as string[];

  // Contact and company name lookups are independent of each other.
  const [{ data: contactData }, { data: companyData }] = await Promise.all([
    contactIds.length > 0
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .eq("workspace_id", workspaceId)
          .in("id", contactIds)
      : Promise.resolve({ data: null }),
    companyIds.length > 0
      ? supabase
          .from("companies")
          .select("id, name")
          .eq("workspace_id", workspaceId)
          .in("id", companyIds)
      : Promise.resolve({ data: null }),
  ]);

  const contactById = new Map<string, ContactRow>();
  for (const contact of (contactData ?? []) as ContactRow[]) {
    contactById.set(contact.id, contact);
  }

  const companyById = new Map<string, CompanyRow>();
  for (const company of (companyData ?? []) as CompanyRow[]) {
    companyById.set(company.id, company);
  }

  const probabilityOf = (deal: DealRow): number =>
    stageById.get(deal.stage_id)?.probability ?? 0;

  const weightedOf = (deal: DealRow): number => {
    const value = Number(deal.value ?? 0);
    if (deal.status === "won") return value;
    if (deal.status === "lost") return 0;
    return (value * probabilityOf(deal)) / 100;
  };

  // --- Stats: computed from the FULL unfiltered set ---------------------
  // Headline currency = the currency with the most deals overall.
  const countByCurrency = new Map<string, number>();
  for (const deal of deals) {
    const currency = currencyOf(deal);
    countByCurrency.set(currency, (countByCurrency.get(currency) ?? 0) + 1);
  }
  let headlineCurrency = "BDT";
  let headlineCount = -1;
  for (const [currency, count] of countByCurrency) {
    if (count > headlineCount) {
      headlineCount = count;
      headlineCurrency = currency;
    }
  }

  const isOpen = (deal: DealRow) => deal.status === "open";
  const openTotals = sumByCurrency(deals, isOpen);
  const weightedTotals = sumByCurrency(deals, isOpen, (deal) =>
    probabilityOf(deal) / 100,
  );
  const wonTotals = sumByCurrency(deals, (deal) => deal.status === "won");
  const lostTotals = sumByCurrency(deals, (deal) => deal.status === "lost");

  // Average deal value across open + won deals, per currency.
  const avgByCurrency = new Map<string, { sum: number; count: number }>();
  for (const deal of deals) {
    if (deal.status !== "open" && deal.status !== "won") continue;
    const currency = currencyOf(deal);
    const entry = avgByCurrency.get(currency) ?? { sum: 0, count: 0 };
    entry.sum += Number(deal.value ?? 0);
    entry.count += 1;
    avgByCurrency.set(currency, entry);
  }
  const avgTotals = new Map<string, number>();
  for (const [currency, entry] of avgByCurrency) {
    avgTotals.set(currency, entry.count > 0 ? entry.sum / entry.count : 0);
  }
  const avgDealCount = Array.from(avgByCurrency.values()).reduce(
    (sum, entry) => sum + entry.count,
    0,
  );

  const wonCount = deals.filter((deal) => deal.status === "won").length;
  const lostCount = deals.filter((deal) => deal.status === "lost").length;
  const closedCount = wonCount + lostCount;
  const winRate = closedCount > 0 ? Math.round((wonCount / closedCount) * 100) : null;

  // Average sales cycle: creation → last update on closed deals. The
  // deals table has no dedicated closed-at timestamp, so updated_at is
  // the closest honest proxy — labelled as an approximation in the UI.
  let avgCycleDays: number | null = null;
  const cycleDays: number[] = [];
  for (const deal of deals) {
    if (deal.status !== "won" && deal.status !== "lost") continue;
    const created = new Date(deal.created_at).getTime();
    const updated = new Date(deal.updated_at).getTime();
    if (Number.isFinite(created) && Number.isFinite(updated) && updated >= created) {
      cycleDays.push((updated - created) / 86_400_000);
    }
  }
  if (cycleDays.length > 0) {
    avgCycleDays =
      cycleDays.reduce((sum, days) => sum + days, 0) / cycleDays.length;
  }

  // --- Filters -----------------------------------------------------------
  const pipelineFilter =
    params.pipeline && pipelineById.has(params.pipeline) ? params.pipeline : "";
  const stageFilter =
    params.stage && stageById.has(params.stage) ? params.stage : "";
  const ownerFilter = params.owner?.trim() ?? "";
  const statusFilter =
    params.status &&
    (DEAL_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const priorityFilter =
    params.priority &&
    (DEAL_PRIORITIES as readonly string[]).includes(params.priority)
      ? params.priority
      : "";
  const textFilter = params.q?.trim().toLowerCase() ?? "";

  const filtered = deals.filter((deal) => {
    if (pipelineFilter && deal.pipeline_id !== pipelineFilter) return false;
    if (stageFilter && deal.stage_id !== stageFilter) return false;
    if (statusFilter && deal.status !== statusFilter) return false;
    if (priorityFilter && priorityOf(deal) !== priorityFilter) return false;
    if (ownerFilter === "unassigned" && deal.assigned_to) return false;
    if (
      ownerFilter &&
      ownerFilter !== "unassigned" &&
      deal.assigned_to !== ownerFilter
    ) {
      return false;
    }
    if (textFilter && !deal.title.toLowerCase().includes(textFilter)) {
      return false;
    }
    return true;
  });

  const stageOptions = pipelineFilter
    ? stages.filter((stage) => stage.pipeline_id === pipelineFilter)
    : stages;
  const hasFilters = Boolean(
    pipelineFilter ||
      stageFilter ||
      ownerFilter ||
      statusFilter ||
      priorityFilter ||
      textFilter,
  );
  const today = todayString();

  return (
    <main className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <TrendingUp size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Opportunities</h1>
        </div>
        <Link href="/control/pipeline" className={styles.btnPrimary}>
          Open board
        </Link>
      </div>

      <p className={styles.summaryLine}>
        <MoneyStat
          label="Open pipeline"
          totals={openTotals}
          preferred={headlineCurrency}
          emptyHint="no open deals yet"
          fallbackHint="value of open deals"
        />{" "}
        ·{" "}
        <MoneyStat
          label="Weighted pipeline"
          totals={weightedTotals}
          preferred={headlineCurrency}
          emptyHint="no open deals yet"
          fallbackHint="open value × stage probability"
        />{" "}
        ·{" "}
        <MoneyStat
          label="Won revenue"
          totals={wonTotals}
          preferred={headlineCurrency}
          emptyHint="no won deals yet"
          fallbackHint="value of won deals"
        />{" "}
        ·{" "}
        <MoneyStat
          label="Lost revenue"
          totals={lostTotals}
          preferred={headlineCurrency}
          emptyHint="no lost deals yet"
          fallbackHint="value of lost deals"
        />{" "}
        ·{" "}
        <MoneyStat
          label="Average deal value"
          totals={avgTotals}
          preferred={headlineCurrency}
          emptyHint="no open or won deals yet"
          fallbackHint={`across ${avgDealCount} open + won deals`}
        />{" "}
        · Win rate{" "}
        <strong>{winRate === null ? "—" : `${winRate}%`}</strong>
        {closedCount > 0
          ? ` (${wonCount} won · ${lostCount} lost)`
          : " (no closed deals yet)"}{" "}
        · Avg. sales cycle{" "}
        <strong>
          {avgCycleDays === null
            ? "—"
            : `${avgCycleDays >= 10 ? Math.round(avgCycleDays) : avgCycleDays.toFixed(1)} days`}
        </strong>{" "}
        (creation to last update on closed deals — an approximation)
      </p>

      <div>
        <form method="get" className={styles.toolbar}>
          <input
            className={`${styles.quietInput} ${styles.grow}`}
            name="q"
            placeholder="Search deal titles..."
            defaultValue={params.q ?? ""}
          />
          <select
            className={styles.quietSelect}
            name="pipeline"
            defaultValue={pipelineFilter}
          >
            <option value="">All pipelines</option>
            {pipelines.map((pipeline) => (
              <option key={pipeline.id} value={pipeline.id}>
                {pipeline.name}
              </option>
            ))}
          </select>
          <select
            className={styles.quietSelect}
            name="stage"
            defaultValue={stageFilter}
          >
            <option value="">All stages</option>
            {stageOptions.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {pipelineFilter || pipelines.length <= 1
                  ? stage.name
                  : `${stage.name} · ${pipelineById.get(stage.pipeline_id)?.name ?? "Pipeline"}`}
              </option>
            ))}
          </select>
          <select
            className={styles.quietSelect}
            name="owner"
            defaultValue={ownerFilter}
          >
            <option value="">All owners</option>
            <option value="unassigned">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
          <select
            className={styles.quietSelect}
            name="status"
            defaultValue={statusFilter}
          >
            <option value="">All statuses</option>
            {DEAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            className={styles.quietSelect}
            name="priority"
            defaultValue={priorityFilter}
          >
            <option value="">All priorities</option>
            {DEAL_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.btnQuiet}>
            Filter
          </button>
          {hasFilters && (
            <Link
              href="/control/sales/opportunities"
              className={styles.btnQuiet}
            >
              Clear
            </Link>
          )}
        </form>

        <div style={{ height: 10 }} />

        {deals.length === 0 ? (
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainTitle}>No deals yet</p>
            <p className={styles.emptyPlainText}>
              Deals created on the pipeline board will appear here with
              their numbers.
            </p>
            <Link href="/control/pipeline" className={styles.btnPrimary}>
              Open board
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainTitle}>
              No deals match these filters
            </p>
            <p className={styles.emptyPlainText}>
              Try widening the filters, or clear them to see every deal.
            </p>
            <Link
              href="/control/sales/opportunities"
              className={styles.btnPrimary}
            >
              Clear filters
            </Link>
          </div>
        ) : (
          <>
            <p className={styles.cellMuted} style={{ marginBottom: 12 }}>
              Showing {filtered.length} of {deals.length} deals
            </p>
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 200 }} />
                  <col style={{ minWidth: 160 }} />
                  <col style={{ minWidth: 120 }} />
                  <col style={{ minWidth: 100 }} />
                  <col style={{ minWidth: 100 }} />
                  <col style={{ minWidth: 70 }} />
                  <col style={{ minWidth: 130 }} />
                  <col style={{ minWidth: 90 }} />
                  <col style={{ minWidth: 120 }} />
                  <col style={{ minWidth: 90 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={styles.dbTh}>
                        <Briefcase size={13} /> Deal
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Building2 size={13} /> Company / Contact
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <GitBranch size={13} /> Stage
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Wallet size={13} /> Value
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Gauge size={13} /> Weighted
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Gauge size={13} /> Prob.
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <CalendarDays size={13} /> Expected close
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Flag size={13} /> Priority
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <User size={13} /> Owner
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <CircleDot size={13} /> Status
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((deal) => {
                    const stage = stageById.get(deal.stage_id);
                    const contact = deal.contact_id
                      ? contactById.get(deal.contact_id)
                      : undefined;
                    const company = deal.company_id
                      ? companyById.get(deal.company_id)
                      : undefined;
                    const priority = priorityBadge(priorityOf(deal));
                    const overdue =
                      deal.status === "open" &&
                      deal.expected_close_date !== null &&
                      deal.expected_close_date < today;
                    return (
                      <tr key={deal.id}>
                        <td>
                          <Link href={`/control/pipeline/${deal.id}`}>
                            {deal.title}
                          </Link>
                          <div className={styles.cellMuted}>
                            {pipelineById.get(deal.pipeline_id)?.name ??
                              "Pipeline"}
                            {deal.source ? ` · ${deal.source}` : ""}
                          </div>
                        </td>
                        <td>
                          {company?.name ?? (contact ? contactName(contact) : "—")}
                          {company && contact && (
                            <div className={styles.cellMuted}>
                              {contactName(contact)}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className={stageBadgeClass(stage?.color)}>
                            {stage?.name ?? "Unknown stage"}
                          </span>
                        </td>
                        <td className={styles.cellStrong}>
                          {formatMoney(Number(deal.value ?? 0), currencyOf(deal))}
                        </td>
                        <td>
                          {formatMoney(weightedOf(deal), currencyOf(deal))}
                        </td>
                        <td className={styles.cellMuted}>
                          {probabilityOf(deal)}%
                        </td>
                        <td>
                          {deal.expected_close_date ? (
                            <span
                              style={
                                overdue
                                  ? { color: "#B42318", fontWeight: 600 }
                                  : undefined
                              }
                            >
                              {formatDate(deal.expected_close_date)}
                              {overdue ? " · overdue" : ""}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <span className={priority.cls}>{priority.label}</span>
                        </td>
                        <td className={styles.cellMuted}>
                          {deal.assigned_to
                            ? (memberNameById.get(deal.assigned_to) ??
                              "Team member")
                            : "Unassigned"}
                        </td>
                        <td>
                          <span className={statusBadgeClass(deal.status)}>
                            {deal.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
