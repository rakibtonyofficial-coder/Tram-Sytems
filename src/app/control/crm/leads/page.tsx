import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { scoreLead } from "@/lib/control/lead-score";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Contact } from "@/types/control/crm";
import {
  assignLead,
  convertLead,
  createLead,
  updateLeadScore,
  updateLeadStatus,
} from "./actions";
import SubmitButton from "../../ui/submit-button";
import {
  Building2,
  CalendarClock,
  CircleDot,
  Compass,
  Gauge,
  Settings2,
  User,
  UserPlus,
  Wallet,
} from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "unqualified",
  "nurturing",
  "converted",
  "lost",
] as const;

// The lead-only columns arrive with the CRM depth migration; until it
// runs, the leads query errors and the page shows the "not live"
// notice instead of crashing (same graceful pattern as Contacts).
type LeadRow = Contact & {
  lead_status: string | null;
  lead_score: number | null;
  budget: number | string | null;
  requirements: string | null;
  expected_timeline: string | null;
  archived_at: string | null;
  last_contacted_at: string | null;
  companies: { name: string } | null;
};

type MemberOption = { userId: string; name: string };

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A lead needs at least a first name.",
  "create-failed":
    "Something went wrong saving that lead. Please check the fields and try again.",
  "update-failed":
    "Something went wrong saving that change. Please try again.",
  "convert-failed": "That lead could not be converted. Please try again.",
  "no-pipeline":
    "Set up a pipeline first (Sales → Pipelines) — a deal needs somewhere to land.",
  "lead-not-found": "That lead could not be found in this workspace.",
  "invalid-owner": "That person is not a member of this workspace.",
};

function statusBadge(lead: LeadRow): { label: string; cls: string; outline?: boolean } {
  switch (lead.lead_status ?? "new") {
    case "contacted":
      return { label: "Contacted", cls: styles.badge };
    case "qualified":
      return { label: "Qualified", cls: `${styles.badge} ${styles.badgeGreen}` };
    case "unqualified":
      return { label: "Unqualified", cls: `${styles.badge} ${styles.badgeRed}` };
    case "nurturing":
      return { label: "Nurturing", cls: `${styles.badge} ${styles.badgeAmber}` };
    case "converted":
      // Green outline: same green badge with the fill removed.
      return {
        label: "Converted",
        cls: `${styles.badge} ${styles.badgeGreen}`,
        outline: true,
      };
    case "lost":
      return { label: "Lost", cls: styles.badge };
    default:
      return { label: "New", cls: `${styles.badge} ${styles.badgePurple}` };
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatBudget(value: number | string | null): string {
  if (value == null) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

const miniFormStyle = {
  display: "flex",
  gap: 6,
  alignItems: "center",
  marginTop: 8,
  flexWrap: "wrap",
} as const;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; source?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const statusFilter =
    params.status &&
    (LEAD_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const sourceFilter = params.source?.trim() ?? "";

  // --- Leads (filtered view) -------------------------------------------
  let query = supabase
    .from("contacts")
    .select("*, companies(name)")
    .eq("workspace_id", workspaceId)
    .eq("lifecycle_stage", "lead")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  if (statusFilter === "new") {
    // "New" covers both an explicit 'new' and leads never touched
    // since before the lead_status column existed (NULL).
    query = query.or("lead_status.eq.new,lead_status.is.null");
  } else if (statusFilter) {
    query = query.eq("lead_status", statusFilter);
  }
  if (sourceFilter) {
    query = query.eq("source", sourceFilter);
  }

  const { data, error } = await query;
  const leads = (data ?? []) as LeadRow[];
  const leadIds = leads.map((lead) => lead.id);

  // --- Stats (unfiltered lead set) --------------------------------------
  let totalLeads = 0;
  let newCount = 0;
  let qualifiedCount = 0;
  let convertedCount = 0;
  let avgScore: number | null = null;

  if (!error) {
    const { data: statRows } = await supabase
      .from("contacts")
      .select("lead_status, lead_score")
      .eq("workspace_id", workspaceId)
      .eq("lifecycle_stage", "lead")
      .is("archived_at", null)
      .limit(1000);

    const rows = statRows ?? [];
    totalLeads = rows.length;
    const scores: number[] = [];
    for (const row of rows) {
      const status = (row.lead_status as string | null) ?? "new";
      if (status === "new") newCount += 1;
      if (status === "qualified") qualifiedCount += 1;
      if (status === "converted") convertedCount += 1;
      if (typeof row.lead_score === "number") scores.push(row.lead_score);
    }
    avgScore = scores.length
      ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
      : null;
  }

  // --- Supporting data (companies, sources, members) --------------------
  const [{ data: companies }, { data: sourceRows }, { data: memberRows }] =
    await Promise.all([
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name"),
      supabase
        .from("contacts")
        .select("source")
        .eq("workspace_id", workspaceId)
        .eq("lifecycle_stage", "lead")
        .not("source", "is", null)
        .limit(500),
      supabase
        .from("workspace_members")
        .select("user_id")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
        .limit(200),
    ]);

  const sources = [
    ...new Set(
      (sourceRows ?? [])
        .map((row) => row.source as string | null)
        .filter((s): s is string => Boolean(s && s.trim()))
    ),
  ].sort();

  const memberIds = (memberRows ?? []).map((m) => m.user_id as string);
  const { data: profileRows } = memberIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", memberIds)
    : { data: [] as { id: string; full_name: string | null }[] };

  const nameByUserId = new Map<string, string>(
    (profileRows ?? []).map((p) => [
      p.id as string,
      (p.full_name as string | null)?.trim() || "Team member",
    ])
  );
  const members: MemberOption[] = memberIds.map((userId) => ({
    userId,
    name: nameByUserId.get(userId) ?? "Team member",
  }));

  // --- Activity rollups (batched: next open follow-up + last activity) --
  const nextFollowUpByLead = new Map<string, string>();
  const lastActivityByLead = new Map<string, string>();

  if (!error && leadIds.length > 0) {
    const [{ data: openRows }, { data: recentRows }] = await Promise.all([
      supabase
        .from("activities")
        .select("contact_id, due_at")
        .eq("workspace_id", workspaceId)
        .in("contact_id", leadIds)
        .is("completed_at", null)
        .not("due_at", "is", null)
        .not("activity_type", "in", "(note,form_submission)")
        .order("due_at", { ascending: true })
        .limit(1000),
      supabase
        .from("activities")
        .select("contact_id, created_at")
        .eq("workspace_id", workspaceId)
        .in("contact_id", leadIds)
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

    for (const row of openRows ?? []) {
      const contactId = row.contact_id as string | null;
      const dueAt = row.due_at as string | null;
      if (contactId && dueAt && !nextFollowUpByLead.has(contactId)) {
        nextFollowUpByLead.set(contactId, dueAt);
      }
    }
    for (const row of recentRows ?? []) {
      const contactId = row.contact_id as string | null;
      const createdAt = row.created_at as string | null;
      if (contactId && createdAt && !lastActivityByLead.has(contactId)) {
        lastActivityByLead.set(contactId, createdAt);
      }
    }
  }

  // --- Computed lead scores (rule-based, on read) ---------------------
  // Batched like the rollups above: one activity-count query and one
  // deals query cover every lead on screen.
  const computedScoreByLead = new Map<string, number>();
  if (!error && leadIds.length > 0) {
    const [{ data: countRows }, { data: dealRows }] = await Promise.all([
      supabase
        .from("activities")
        .select("contact_id")
        .eq("workspace_id", workspaceId)
        .in("contact_id", leadIds)
        .limit(5000),
      supabase
        .from("deals")
        .select("contact_id, status, value")
        .eq("workspace_id", workspaceId)
        .in("contact_id", leadIds),
    ]);
    const activityCountByLead = new Map<string, number>();
    for (const row of countRows ?? []) {
      const contactId = row.contact_id as string | null;
      if (contactId) {
        activityCountByLead.set(
          contactId,
          (activityCountByLead.get(contactId) ?? 0) + 1
        );
      }
    }
    const dealRollup = new Map<
      string,
      { open: number; openValue: number; won: number }
    >();
    for (const row of dealRows ?? []) {
      const contactId = row.contact_id as string | null;
      if (!contactId) continue;
      const entry = dealRollup.get(contactId) ?? { open: 0, openValue: 0, won: 0 };
      if (row.status === "open") {
        entry.open += 1;
        entry.openValue += Number(row.value ?? 0);
      } else if (row.status === "won") {
        entry.won += 1;
      }
      dealRollup.set(contactId, entry);
    }
    for (const lead of leads) {
      const dealsForLead = dealRollup.get(lead.id) ?? {
        open: 0,
        openValue: 0,
        won: 0,
      };
      computedScoreByLead.set(
        lead.id,
        scoreLead({
          email: lead.email,
          phone: lead.phone,
          companyId: lead.company_id,
          source: lead.source,
          jobTitle: lead.job_title,
          activityCount: activityCountByLead.get(lead.id) ?? 0,
          hasOpenFollowUp: nextFollowUpByLead.has(lead.id),
          lastActivityAt: lastActivityByLead.get(lead.id) ?? null,
          lastContactedAt: lead.last_contacted_at,
          openDealCount: dealsForLead.open,
          openDealValueMajor: dealsForLead.openValue,
          wonDealCount: dealsForLead.won,
          budget:
            lead.budget !== null && lead.budget !== undefined
              ? Number(lead.budget)
              : null,
        }).score
      );
    }
  }

  const now = new Date();
  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["update-failed"])
    : null;

  return (
    <main className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <UserPlus size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Leads</h1>
        </div>
        <a href="#add-lead" className={styles.btnPrimary}>
          Add lead
        </a>
      </div>

      {error && (
        <div className={styles.notice}>
          The CRM depth fields are not live on Supabase yet. Run
          supabase/migrations/20261207001000_crm_depth.sql in the Supabase SQL
          Editor, then reload this page.
        </div>
      )}
      {errorMessage && <div className={styles.error}>{errorMessage}</div>}

      <p className={styles.summaryLine}>
        <strong>{totalLeads}</strong> lead{totalLeads === 1 ? "" : "s"} ·{" "}
        <strong>{newCount}</strong> new · <strong>{qualifiedCount}</strong>{" "}
        qualified · <strong>{convertedCount}</strong> converted · avg. score{" "}
        <strong>{avgScore ?? "—"}</strong>
      </p>

      <div>
        <form method="get" className={styles.toolbar}>
          <select
            className={styles.quietSelect}
            name="status"
            defaultValue={statusFilter}
          >
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            className={styles.quietSelect}
            name="source"
            defaultValue={sourceFilter}
          >
            <option value="">All sources</option>
            {sources.map((source) => (
              <option key={source} value={source}>
                {source}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.btnQuiet}>
            Filter
          </button>
        </form>

        <div style={{ height: 10 }} />

        {leads.length === 0 && !error ? (
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainTitle}>No leads here</p>
            <p className={styles.emptyPlainText}>
              Nothing matches this view. Add a lead below, or clear the
              filters to see the whole pipeline of people.
            </p>
          </div>
        ) : (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 190 }} />
                <col style={{ minWidth: 140 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 130 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 90 }} />
                <col style={{ minWidth: 150 }} />
                <col style={{ minWidth: 120 }} />
                <col style={{ minWidth: 100 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <User size={13} /> Name
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Building2 size={13} /> Company
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CircleDot size={13} /> Status
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Gauge size={13} /> Score
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Compass size={13} /> Source
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Wallet size={13} /> Budget
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CalendarClock size={13} /> Next follow-up
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <User size={13} /> Owner
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Settings2 size={13} /> Manage
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
                  const badge = statusBadge(lead);
                  const name = contactName(lead);
                  const nextDue = nextFollowUpByLead.get(lead.id) ?? null;
                  const nextOverdue = nextDue
                    ? new Date(nextDue) < now
                    : false;
                  const lastActivity = lastActivityByLead.get(lead.id) ?? null;
                  const score = lead.lead_score;
                  return (
                    <tr key={lead.id}>
                      <td>
                        <Link href={`/control/crm/contacts/${lead.id}`}>
                          {name}
                        </Link>
                        {lead.email && (
                          <div className={styles.cellMuted}>{lead.email}</div>
                        )}
                      </td>
                      <td>{lead.companies?.name ?? "—"}</td>
                      <td>
                        <span
                          className={badge.cls}
                          style={
                            badge.outline
                              ? { background: "transparent" }
                              : undefined
                          }
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td>
                        {score == null ? (
                          <span className={styles.cellMuted}>Manual —</span>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              minWidth: 110,
                            }}
                          >
                            <div
                              className={styles.progressTrack}
                              style={{ flex: 1 }}
                            >
                              <div
                                className={styles.progressFill}
                                style={{ width: `${score}%` }}
                              />
                            </div>
                            <span className={styles.cellStrong}>{score}</span>
                          </div>
                        )}
                        {computedScoreByLead.has(lead.id) && (
                          <div style={{ marginTop: 4 }}>
                            <span
                              className={
                                (computedScoreByLead.get(lead.id) ?? 0) >= 70
                                  ? `${styles.badge} ${styles.badgeGreen}`
                                  : (computedScoreByLead.get(lead.id) ?? 0) >= 40
                                    ? `${styles.badge} ${styles.badgeAmber}`
                                    : styles.badge
                              }
                              title="Computed score — rule-based, from profile completeness, activity and deals"
                            >
                              Auto {computedScoreByLead.get(lead.id)}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className={styles.cellMuted}>
                        {lead.source ?? "—"}
                      </td>
                      <td>{formatBudget(lead.budget)}</td>
                      <td>
                        {nextDue ? (
                          <>
                            <span
                              style={
                                nextOverdue
                                  ? { color: "#B42318", fontWeight: 600 }
                                  : undefined
                              }
                            >
                              {formatDate(nextDue)}
                              {nextOverdue ? " · overdue" : ""}
                            </span>
                            {lastActivity && (
                              <div className={styles.cellMuted}>
                                Last activity {formatDate(lastActivity)}
                              </div>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={styles.cellMuted}>
                        {lead.assigned_to
                          ? (nameByUserId.get(lead.assigned_to) ??
                            "Team member")
                          : "Unassigned"}
                      </td>
                      <td>
                        <details>
                          <summary
                            className={styles.btnQuiet}
                            style={{ cursor: "pointer", listStyle: "none" }}
                          >
                            Manage
                          </summary>
                          <div style={{ minWidth: 250, paddingTop: 4 }}>
                            <form action={updateLeadStatus} style={miniFormStyle}>
                              <input type="hidden" name="id" value={lead.id} />
                              <select
                                className={styles.select}
                                name="lead_status"
                                defaultValue={lead.lead_status ?? "new"}
                                aria-label="Lead status"
                              >
                                {LEAD_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {status}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="submit"
                                className={`${styles.btnGhost} ${styles.btnSmall}`}
                              >
                                Save status
                              </button>
                            </form>

                            <form action={updateLeadScore} style={miniFormStyle}>
                              <input type="hidden" name="id" value={lead.id} />
                              <input
                                className={styles.input}
                                type="number"
                                name="lead_score"
                                min={0}
                                max={100}
                                step={1}
                                defaultValue={score ?? ""}
                                placeholder="0–100"
                                style={{ width: 90 }}
                                aria-label="Lead score"
                              />
                              <button
                                type="submit"
                                className={`${styles.btnGhost} ${styles.btnSmall}`}
                              >
                                Save score
                              </button>
                            </form>

                            <form action={assignLead} style={miniFormStyle}>
                              <input type="hidden" name="id" value={lead.id} />
                              <select
                                className={styles.select}
                                name="assigned_to"
                                defaultValue={lead.assigned_to ?? ""}
                                aria-label="Lead owner"
                              >
                                <option value="">Unassigned</option>
                                {members.map((member) => (
                                  <option
                                    key={member.userId}
                                    value={member.userId}
                                  >
                                    {member.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="submit"
                                className={`${styles.btnGhost} ${styles.btnSmall}`}
                              >
                                Assign
                              </button>
                            </form>

                            {lead.lead_status === "converted" ? (
                              <p
                                className={styles.cellMuted}
                                style={{ marginTop: 10 }}
                              >
                                Converted — the deal lives in the pipeline,
                                this record keeps the lead history.
                              </p>
                            ) : (
                              <form action={convertLead} style={miniFormStyle}>
                                <input type="hidden" name="id" value={lead.id} />
                                <input
                                  className={styles.input}
                                  name="deal_title"
                                  defaultValue={`${name} — Deal`}
                                  aria-label="Deal title"
                                />
                                <input
                                  className={styles.input}
                                  type="number"
                                  name="deal_value"
                                  min={0}
                                  step="0.01"
                                  defaultValue={
                                    lead.budget != null
                                      ? Number(lead.budget)
                                      : ""
                                  }
                                  placeholder="Value"
                                  style={{ width: 110 }}
                                  aria-label="Deal value"
                                />
                                <button
                                  type="submit"
                                  className={`${styles.btnPrimary} ${styles.btnSmall}`}
                                >
                                  Convert to deal
                                </button>
                              </form>
                            )}

                            <div
                              className={styles.linkRow}
                              style={{ marginTop: 10 }}
                            >
                              <Link
                                href={`/control/crm/contacts/${lead.id}`}
                                className={styles.cellMuted}
                              >
                                Open contact
                              </Link>
                              <Link
                                href={`/control/crm/contacts/${lead.id}`}
                                className={styles.cellMuted}
                              >
                                Add follow-up
                              </Link>
                            </div>
                          </div>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={9} style={{ padding: 0, borderBottom: "none" }}>
                    <a href="#add-lead" className={styles.ghostRow}>
                      New lead
                    </a>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <section
        className={styles.plainSection}
        id="add-lead"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Add a lead</h2>
        <p className={styles.panelHint}>
          A lead is a contact at the start of the relationship — qualify it
          here, convert it into a deal when it is ready.
        </p>
        <form action={createLead} className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>First name *</span>
              <input className={styles.input} name="first_name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Last name</span>
              <input className={styles.input} name="last_name" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Email</span>
              <input className={styles.input} name="email" type="email" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Phone</span>
              <input className={styles.input} name="phone" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Company</span>
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Source</span>
              <input
                className={styles.input}
                name="source"
                placeholder="Facebook, referral, website..."
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Lead status</span>
              <select
                className={styles.select}
                name="lead_status"
                defaultValue="new"
              >
                {LEAD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Lead score (0–100)</span>
              <input
                className={styles.input}
                type="number"
                name="lead_score"
                min={0}
                max={100}
                step={1}
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Budget</span>
              <input
                className={styles.input}
                type="number"
                name="budget"
                min={0}
                step="0.01"
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Expected timeline</span>
              <input
                className={styles.input}
                name="expected_timeline"
                placeholder="This month, Q1, no rush..."
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Requirements</span>
            <textarea className={styles.textarea} name="requirements" />
          </label>
          <div>
            <SubmitButton label="Add lead" />
          </div>
        </form>
      </section>
    </main>
  );
}
