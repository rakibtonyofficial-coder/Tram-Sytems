import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  contactName,
  type Activity,
  type Deal,
} from "@/types/control/crm";
import {
  addDealFollowUp,
  addDealNote,
  deleteDeal,
  markDealStatus,
  updateDeal,
} from "./actions";
import {
  LOST_REASONS,
  NO_LOST_REASON_LABEL,
  lostReasonLabel,
  parseLostReason,
} from "@/lib/control/sales";
import {
  Building2,
  CalendarDays,
  CircleDot,
  Compass,
  Flag,
  Gauge,
  GitBranch,
  User,
  Wallet,
} from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type DealRow = Deal & {
  // Sales-migration fields — read defensively until the migration runs.
  priority?: string | null;
  source?: string | null;
  lost_reason?: string | null;
  // Sales-complete migration field (20261210090000) — defensive too.
  lost_note?: string | null;
  pipelines: { id: string; name: string } | null;
  contacts: { id: string; first_name: string; last_name: string | null } | null;
  companies: { id: string; name: string } | null;
};

type StageRow = {
  id: string;
  name: string;
  position: number;
  probability: number;
};

type ContactOption = {
  id: string;
  first_name: string;
  last_name: string | null;
};

type CompanyOption = {
  id: string;
  name: string;
};

type MemberOption = {
  id: string;
  name: string;
};

type ActivityRow = Activity & {
  created_by: string | null;
};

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

function statusBadgeClass(status: string): string {
  switch (status) {
    case "won":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "lost":
      return `${styles.badge} ${styles.badgeRed}`;
    case "open":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function activityBadgeClass(type: string): string {
  return type === "follow_up"
    ? `${styles.badge} ${styles.badgeAmber}`
    : `${styles.badge} ${styles.badgePurple}`;
}

function priorityOf(deal: DealRow): string {
  return deal.priority === "high" || deal.priority === "low"
    ? deal.priority
    : "medium";
}

function priorityBadgeClass(priority: string): string {
  switch (priority) {
    case "high":
      return `${styles.badge} ${styles.badgeRed}`;
    case "low":
      return styles.badge;
    default:
      return `${styles.badge} ${styles.badgeAmber}`;
  }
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

export default async function DealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Plain column select only: deals has NO foreign key to pipelines (only a
  // composite FK to pipeline_stages), so an embedded pipelines(...) select
  // makes PostgREST error the whole query and every deal looks "not found".
  // Related display data is fetched with separate lookups below instead.
  const { data: dealData } = await supabase
    .from("deals")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!dealData) {
    return (
      <main className={styles.page}>
        <div className={styles.docWrap}>
          <Link href="/control/pipeline" className={styles.docBack}>
            ← Pipeline
          </Link>
          <h1 className={styles.docTitle} style={{ marginTop: 14 }}>
            Deal not found
          </h1>
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainText}>
              This deal does not exist in this workspace, or it may have been
              deleted.
            </p>
            <Link href="/control/pipeline" className={styles.btnPrimary}>
              Back to pipeline
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const dealBase = dealData as Omit<
    DealRow,
    "pipelines" | "contacts" | "companies"
  >;

  // Separate parallel lookups for the related display data, adapted into the
  // shape the rest of the page consumes (deal.pipelines / .contacts /
  // .companies).
  const [pipelineResult, contactResult, companyResult] = await Promise.all([
    supabase
      .from("pipelines")
      .select("id, name")
      .eq("id", dealBase.pipeline_id)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    dealBase.contact_id
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .eq("id", dealBase.contact_id)
          .eq("workspace_id", workspaceId)
          .maybeSingle()
      : null,
    dealBase.company_id
      ? supabase
          .from("companies")
          .select("id, name")
          .eq("id", dealBase.company_id)
          .eq("workspace_id", workspaceId)
          .maybeSingle()
      : null,
  ]);

  const deal: DealRow = {
    ...dealBase,
    pipelines: (pipelineResult.data as DealRow["pipelines"]) ?? null,
    contacts: (contactResult?.data as DealRow["contacts"]) ?? null,
    companies: (companyResult?.data as DealRow["companies"]) ?? null,
  };

  const [
    { data: stageRows },
    { data: contactRows },
    { data: companyRows },
    { data: activityRows },
    members,
  ] = await Promise.all([
    supabase
      .from("pipeline_stages")
      .select("id, name, position, probability")
      .eq("workspace_id", workspaceId)
      .eq("pipeline_id", deal.pipeline_id)
      .order("position"),
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .order("first_name"),
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
    supabase
      .from("activities")
      .select(
        "id, activity_type, title, description, due_at, completed_at, created_at, created_by",
      )
      .eq("deal_id", id)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(50),
    loadMembers(supabase, workspaceId),
  ]);

  const stages = (stageRows ?? []) as StageRow[];
  const contacts = (contactRows ?? []) as ContactOption[];
  const companies = (companyRows ?? []) as CompanyOption[];
  const activities = (activityRows ?? []) as ActivityRow[];

  const currentStage = stages.find((stage) => stage.id === deal.stage_id);
  const probability = currentStage?.probability ?? 0;
  const weightedValue = (Number(deal.value) * probability) / 100;

  // Author names for the timeline (profiles for anyone who logged activity
  // and is not already covered by the member list).
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));
  const authorIds = Array.from(
    new Set(
      activities
        .map((activity) => activity.created_by)
        .filter((authorId): authorId is string => Boolean(authorId)),
    ),
  ).filter((authorId) => !memberNameById.has(authorId));
  if (authorIds.length > 0) {
    const { data: authorProfiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", authorIds);
    for (const profile of authorProfiles ?? []) {
      memberNameById.set(
        profile.id as string,
        (profile.full_name as string | null)?.trim() || "Team member",
      );
    }
  }

  const closeOverdue =
    deal.status === "open" &&
    deal.expected_close_date !== null &&
    deal.expected_close_date < todayString();

  const priority = priorityOf(deal);
  const isLostContext =
    deal.status === "lost" ||
    (currentStage?.name.trim().toLowerCase() ?? "") === "lost";

  const nowTime = new Date().getTime();

  const subtitleParts = [
    deal.pipelines?.name ?? "Pipeline",
    currentStage ? `Stage: ${currentStage.name}` : null,
    deal.contacts ? contactName(deal.contacts) : null,
    deal.companies?.name ?? null,
  ].filter(Boolean);

  const ownerName = deal.assigned_to
    ? (members.find((member) => member.id === deal.assigned_to)?.name ??
      "Team member")
    : null;

  return (
    <main className={styles.page}>
      <div className={styles.docWrap}>
      <Link href="/control/pipeline" className={styles.docBack}>
        ← Pipeline
      </Link>
      <h1 className={styles.docTitle} style={{ marginTop: 14 }}>
        {deal.title}
      </h1>
      <p className={styles.docSubtitle}>{subtitleParts.join(" · ")}</p>
      <div className={styles.docActions}>
        <span className={statusBadgeClass(deal.status)}>{deal.status}</span>
        <span className={priorityBadgeClass(priority)}>
          {priority} priority
        </span>
        {deal.status === "open" ? (
          <>
            <form action={markDealStatus}>
              <input type="hidden" name="id" value={deal.id} />
              <input type="hidden" name="target_status" value="won" />
              <button
                type="submit"
                className={`${styles.btnPrimary} ${styles.btnSmall}`}
              >
                Mark won
              </button>
            </form>
            <form
              action={markDealStatus}
              style={{ display: "flex", gap: 8, alignItems: "center" }}
            >
              <input type="hidden" name="id" value={deal.id} />
              <input type="hidden" name="target_status" value="lost" />
              <select
                className={styles.quietSelect}
                name="lost_reason"
                defaultValue={parseLostReason(deal.lost_reason) ?? ""}
                aria-label="Lost reason"
              >
                <option value="">Lost reason (optional)</option>
                {LOST_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              <input
                className={styles.quietInput}
                name="lost_note"
                placeholder="Note (optional)"
                defaultValue={deal.lost_note ?? ""}
                style={{ width: 160 }}
                aria-label="Lost note"
              />
              <button type="submit" className={styles.btnQuietDanger}>
                Mark lost
              </button>
            </form>
          </>
        ) : (
          <form action={markDealStatus}>
            <input type="hidden" name="id" value={deal.id} />
            <input type="hidden" name="target_status" value="open" />
            <button type="submit" className={styles.btnQuiet}>
              Reopen
            </button>
          </form>
        )}
      </div>

      <div className={styles.propList}>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <GitBranch size={15} /> Stage
          </span>
          <span className={styles.propValue}>
            {currentStage ? (
              <>
                {currentStage.name}{" "}
                <span className={styles.propMuted}>
                  · {probability}% probability
                </span>
              </>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <CircleDot size={15} /> Status
          </span>
          <span className={styles.propValue}>
            <span className={statusBadgeClass(deal.status)}>
              {deal.status}
            </span>
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Wallet size={15} /> Value
          </span>
          <span className={styles.propValue}>
            {formatMoney(Number(deal.value), deal.currency)}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Gauge size={15} /> Weighted value
          </span>
          <span className={styles.propValue}>
            {formatMoney(weightedValue, deal.currency)}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <User size={15} /> Contact
          </span>
          <span className={styles.propValue}>
            {deal.contacts ? (
              <Link href={`/control/crm/contacts/${deal.contacts.id}`}>
                {contactName(deal.contacts)}
              </Link>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Building2 size={15} /> Company
          </span>
          <span className={styles.propValue}>
            {deal.companies ? (
              <Link href={`/control/crm/companies/${deal.companies.id}`}>
                {deal.companies.name}
              </Link>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <User size={15} /> Owner
          </span>
          <span className={styles.propValue}>
            {ownerName ?? <span className={styles.propMuted}>Empty</span>}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Flag size={15} /> Priority
          </span>
          <span className={styles.propValue}>
            <span className={priorityBadgeClass(priority)}>{priority}</span>
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Compass size={15} /> Source
          </span>
          <span className={styles.propValue}>
            {deal.source ?? <span className={styles.propMuted}>Empty</span>}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <CalendarDays size={15} /> Expected close
          </span>
          <span className={styles.propValue}>
            {deal.expected_close_date ? (
              <>
                {formatDate(deal.expected_close_date)}
                {closeOverdue && (
                  <span style={{ color: "#B42318" }}> · Overdue</span>
                )}
              </>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        {deal.status === "lost" && (
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <CircleDot size={15} /> Lost reason
            </span>
            <span className={styles.propValue}>
              {lostReasonLabel(deal.lost_reason) === NO_LOST_REASON_LABEL ? (
                <span className={styles.propMuted}>
                  {NO_LOST_REASON_LABEL} — add it in Details below
                </span>
              ) : (
                <>
                  {lostReasonLabel(deal.lost_reason)}
                  {deal.lost_note ? (
                    <span className={styles.propMuted}>
                      {" "}
                      · {deal.lost_note}
                    </span>
                  ) : null}
                </>
              )}
            </span>
          </div>
        )}
      </div>

          <section className={styles.docSection}>
            <h2 className={styles.docSectionTitle}>Details</h2>
            <p className={styles.docSectionHint}>
              Deal information — changing the stage updates the deal status,
              just like dragging it on the board.
            </p>
            <form action={updateDeal} className={styles.form}>
              <input type="hidden" name="id" value={deal.id} />
              <label className={styles.field}>
                <span className={styles.label}>Title *</span>
                <input
                  className={styles.input}
                  name="title"
                  defaultValue={deal.title}
                  required
                />
              </label>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Value</span>
                  <input
                    className={styles.input}
                    name="value"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={Number(deal.value)}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Currency</span>
                  <input
                    className={styles.input}
                    name="currency"
                    defaultValue={deal.currency}
                  />
                </label>
              </div>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Stage</span>
                  <select
                    className={styles.select}
                    name="stage_id"
                    defaultValue={deal.stage_id}
                  >
                    {stages.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {stage.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Expected close</span>
                  <input
                    className={styles.input}
                    name="expected_close_date"
                    type="date"
                    defaultValue={deal.expected_close_date ?? ""}
                  />
                </label>
              </div>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Contact</span>
                  <select
                    className={styles.select}
                    name="contact_id"
                    defaultValue={deal.contact_id ?? ""}
                  >
                    <option value="">No contact</option>
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Company</span>
                  <select
                    className={styles.select}
                    name="company_id"
                    defaultValue={deal.company_id ?? ""}
                  >
                    <option value="">No company</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Assigned to</span>
                <select
                  className={styles.select}
                  name="assigned_to"
                  defaultValue={deal.assigned_to ?? ""}
                >
                  <option value="">Unassigned</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Priority</span>
                  <select
                    className={styles.select}
                    name="priority"
                    defaultValue={priority}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Source</span>
                  <input
                    className={styles.input}
                    name="source"
                    placeholder="Referral, website, Facebook..."
                    defaultValue={deal.source ?? ""}
                  />
                </label>
              </div>
              {isLostContext && (
                <>
                  <div className={styles.formRow}>
                    <label className={styles.field}>
                      <span className={styles.label}>Lost reason</span>
                      <select
                        className={styles.select}
                        name="lost_reason"
                        defaultValue={
                          parseLostReason(deal.lost_reason) ??
                          (deal.lost_reason ?? "")
                        }
                      >
                        <option value="">No reason recorded</option>
                        {deal.lost_reason &&
                          !parseLostReason(deal.lost_reason) && (
                            <option value={deal.lost_reason}>
                              {deal.lost_reason} (recorded earlier)
                            </option>
                          )}
                        {LOST_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span className={styles.label}>Lost note</span>
                      <input
                        className={styles.input}
                        name="lost_note"
                        placeholder="Went with Acme on price..."
                        defaultValue={deal.lost_note ?? ""}
                      />
                    </label>
                  </div>
                </>
              )}
              <label className={styles.field}>
                <span className={styles.label}>Description</span>
                <textarea
                  className={styles.textarea}
                  name="description"
                  defaultValue={deal.description ?? ""}
                />
              </label>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Save changes
                </button>
              </div>
            </form>
          </section>

          <section className={styles.docSection}>
            <h2 className={styles.docSectionTitle}>Danger zone</h2>
            <p className={styles.docSectionHint}>
              Deleting a deal also removes its activity history. This cannot
              be undone.
            </p>
            <form action={deleteDeal}>
              <input type="hidden" name="id" value={deal.id} />
              <button type="submit" className={styles.btnDanger}>
                Delete deal
              </button>
            </form>
          </section>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Activity</h2>
          <p className={styles.docSectionHint}>
            Notes and follow ups for this deal — the full story.
          </p>

          <form action={addDealNote} className={styles.form}>
            <input type="hidden" name="deal_id" value={deal.id} />
            <label className={styles.field}>
              <span className={styles.label}>Add a note</span>
              <input
                className={styles.input}
                name="title"
                placeholder="Called, sent proposal, met on Zoom..."
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Details</span>
              <textarea className={styles.textarea} name="description" />
            </label>
            <div>
              <button
                type="submit"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
              >
                Add note
              </button>
            </div>
          </form>

          <hr className={styles.divider} />

          <form action={addDealFollowUp} className={styles.form}>
            <input type="hidden" name="deal_id" value={deal.id} />
            <label className={styles.field}>
              <span className={styles.label}>Schedule a follow up</span>
              <input
                className={styles.input}
                name="title"
                placeholder="Follow up on the proposal..."
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Due</span>
              <input
                className={styles.input}
                name="due_at"
                type="datetime-local"
              />
            </label>
            <div>
              <button
                type="submit"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
              >
                Add follow up
              </button>
            </div>
          </form>

          <hr className={styles.divider} />

          {activities.length === 0 ? (
            <p className={styles.cellMuted}>
              No activity yet. Notes and follow ups for this deal will appear
              here.
            </p>
          ) : (
            <div>
              {activities.map((activity) => {
                const authorName = activity.created_by
                  ? memberNameById.get(activity.created_by)
                  : undefined;
                const dueState = activity.completed_at
                  ? `Completed ${new Date(activity.completed_at).toLocaleString()}`
                  : activity.due_at
                    ? `Due ${new Date(activity.due_at).toLocaleString()}${
                        new Date(activity.due_at).getTime() < nowTime
                          ? " · Overdue"
                          : ""
                      }`
                    : null;

                return (
                  <div
                    key={activity.id}
                    className={styles.listRow}
                    style={{ alignItems: "flex-start" }}
                  >
                    <div>
                      <div className={styles.linkRow}>
                        <span className={styles.cellStrong}>
                          {activity.title}
                        </span>
                        <span
                          className={activityBadgeClass(activity.activity_type)}
                        >
                          {activity.activity_type}
                        </span>
                      </div>
                      {activity.description && (
                        <p className={styles.cardMeta} style={{ marginTop: 4 }}>
                          {activity.description}
                        </p>
                      )}
                      {(dueState || authorName) && (
                        <p className={styles.cardMeta} style={{ marginTop: 4 }}>
                          {[
                            dueState,
                            authorName ? `by ${authorName}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    <span className={styles.cellMuted}>
                      {new Date(activity.created_at).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
