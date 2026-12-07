import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Activity } from "@/types/control/crm";
import {
  createFollowUp,
  deleteFollowUp,
  markFollowUpDone,
  snoozeFollowUp,
} from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const DAY_MS = 24 * 60 * 60 * 1000;
const TYPE_FILTER = "(note,form_submission)";

type LinkedNames = {
  contactById: Map<string, string>;
  companyById: Map<string, string>;
  dealById: Map<string, string>;
  personById: Map<string, string>;
};

function typeBadge(type: Activity["activity_type"]): { label: string; cls: string } {
  switch (type) {
    case "call":
      return { label: "Call", cls: `${ui.badge} ${ui.badgePurple}` };
    case "follow_up":
      return { label: "Follow up", cls: `${ui.badge} ${ui.badgeAmber}` };
    case "meeting":
      return { label: "Meeting", cls: `${ui.badge} ${ui.badgeGreen}` };
    case "email":
      return { label: "Email", cls: ui.badge };
    case "task":
      return { label: "Task", cls: ui.badge };
    default:
      return { label: type, cls: ui.badge };
  }
}

function relativeDueLabel(due: Date, startToday: Date): string {
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round((dueDay.getTime() - startToday.getTime()) / DAY_MS);
  if (diffDays < 0) {
    return diffDays === -1 ? "1 day overdue" : `${-diffDays} days overdue`;
  }
  if (diffDays === 0) return "Due today";
  if (diffDays === 1) return "Tomorrow";
  return `In ${diffDays} days`;
}

function formatDue(due: Date): string {
  const date = due.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = due.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

const linkStyle = {
  color: "var(--tc-purple-light)",
  fontWeight: 600,
  textDecoration: "none",
} as const;

function FollowUpRow({
  activity,
  names,
  startToday,
  overdue,
}: {
  activity: Activity;
  names: LinkedNames;
  startToday: Date;
  overdue: boolean;
}) {
  const due = activity.due_at ? new Date(activity.due_at) : null;
  const badge = typeBadge(activity.activity_type);
  const contactLabel = activity.contact_id
    ? (names.contactById.get(activity.contact_id) ?? null)
    : null;
  const companyLabel = activity.company_id
    ? (names.companyById.get(activity.company_id) ?? null)
    : null;
  const dealLabel = activity.deal_id
    ? (names.dealById.get(activity.deal_id) ?? null)
    : null;
  const assignee = activity.assigned_to
    ? (names.personById.get(activity.assigned_to) ?? null)
    : null;

  return (
    <div className={ui.listRow} style={{ alignItems: "flex-start" }}>
      <div style={{ minWidth: 0 }}>
        <div className={ui.linkRow} style={{ flexWrap: "wrap" }}>
          <span className={badge.cls}>{badge.label}</span>
          <span className={ui.cellStrong}>{activity.title}</span>
        </div>
        <p className={ui.cardMeta} style={{ marginTop: 5 }}>
          {contactLabel && activity.contact_id ? (
            <>
              <Link href={`/control/crm/contacts/${activity.contact_id}`} style={linkStyle}>
                {contactLabel}
              </Link>
            </>
          ) : null}
          {companyLabel && activity.company_id ? (
            <>
              {contactLabel ? " · " : ""}
              <Link href={`/control/crm/companies/${activity.company_id}`} style={linkStyle}>
                {companyLabel}
              </Link>
            </>
          ) : null}
          {dealLabel ? (
            <>
              {contactLabel || companyLabel ? " · " : ""}
              <Link href={`/control/pipeline/${activity.deal_id}`} style={linkStyle}>
                {dealLabel}
              </Link>
            </>
          ) : null}
          {assignee ? (
            <>
              {contactLabel || companyLabel || dealLabel ? " · " : ""}
              Assigned to {assignee}
            </>
          ) : null}
          {!contactLabel && !companyLabel && !dealLabel && !assignee
            ? "No links"
            : null}
        </p>
        {activity.description ? (
          <p className={ui.cardMeta} style={{ marginTop: 3 }}>
            {activity.description}
          </p>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 8,
          flexShrink: 0,
        }}
      >
        {due ? (
          <span
            className={ui.cellMuted}
            style={overdue ? { color: "#B42318" } : undefined}
          >
            {formatDue(due)} — {relativeDueLabel(due, startToday)}
          </span>
        ) : null}
        <div className={ui.linkRow}>
          <form action={markFollowUpDone}>
            <input type="hidden" name="id" value={activity.id} />
            <button type="submit" className={`${ui.btnPrimary} ${ui.btnSmall}`}>
              Done
            </button>
          </form>
          <form action={snoozeFollowUp}>
            <input type="hidden" name="id" value={activity.id} />
            <button type="submit" className={`${ui.btnGhost} ${ui.btnSmall}`}>
              +1 day
            </button>
          </form>
          <form action={deleteFollowUp}>
            <input type="hidden" name="id" value={activity.id} />
            <button type="submit" className={`${ui.btnDanger} ${ui.btnSmall}`}>
              Delete
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const [
    { data: openData, error },
    { data: completedData },
    { data: contactRows },
    { data: openDealRows },
  ] = await Promise.all([
    supabase
      .from("activities")
      .select("*")
      .eq("workspace_id", workspaceId)
      .not("due_at", "is", null)
      .is("completed_at", null)
      .not("activity_type", "in", TYPE_FILTER)
      .order("due_at", { ascending: true })
      .limit(500),
    supabase
      .from("activities")
      .select("*")
      .eq("workspace_id", workspaceId)
      .not("completed_at", "is", null)
      .not("activity_type", "in", TYPE_FILTER)
      .order("completed_at", { ascending: false })
      .limit(5),
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .order("first_name")
      .limit(500),
    supabase
      .from("deals")
      .select("id, title")
      .eq("workspace_id", workspaceId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const open = (openData ?? []) as Activity[];
  const completed = (completedData ?? []) as Activity[];
  const contacts = contactRows ?? [];
  const openDeals = openDealRows ?? [];

  // Batch-resolve linked record + assignee names for the listed activities.
  const allRows = [...open, ...completed];
  const companyIds = [
    ...new Set(allRows.map((a) => a.company_id).filter(Boolean)),
  ] as string[];
  const dealIds = [
    ...new Set(allRows.map((a) => a.deal_id).filter(Boolean)),
  ] as string[];
  const personIds = [
    ...new Set(allRows.map((a) => a.assigned_to).filter(Boolean)),
  ] as string[];

  const [{ data: companyRows }, { data: dealRows }, { data: profileRows }] =
    await Promise.all([
      companyIds.length
        ? supabase
            .from("companies")
            .select("id, name")
            .eq("workspace_id", workspaceId)
            .in("id", companyIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      dealIds.length
        ? supabase
            .from("deals")
            .select("id, title")
            .eq("workspace_id", workspaceId)
            .in("id", dealIds)
        : Promise.resolve({ data: [] as { id: string; title: string }[] }),
      personIds.length
        ? supabase.from("profiles").select("id, full_name").in("id", personIds)
        : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    ]);

  const names: LinkedNames = {
    contactById: new Map(
      contacts.map((c) => [c.id as string, contactName(c as { first_name: string; last_name: string | null })])
    ),
    companyById: new Map(
      (companyRows ?? []).map((c) => [c.id as string, c.name as string])
    ),
    dealById: new Map(
      (dealRows ?? []).map((d) => [d.id as string, d.title as string])
    ),
    personById: new Map(
      (profileRows ?? []).map((p) => [
        p.id as string,
        (p.full_name as string | null)?.trim() || "Team member",
      ])
    ),
  };

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTomorrow = new Date(startToday.getTime() + DAY_MS);
  const weekEnd = new Date(startToday.getTime() + 8 * DAY_MS);

  const groups = {
    overdue: [] as Activity[],
    today: [] as Activity[],
    upcoming: [] as Activity[],
    later: [] as Activity[],
  };
  for (const activity of open) {
    const due = new Date(activity.due_at as string);
    if (due < startToday) groups.overdue.push(activity);
    else if (due < startTomorrow) groups.today.push(activity);
    else if (due < weekEnd) groups.upcoming.push(activity);
    else groups.later.push(activity);
  }

  const groupSections = [
    {
      key: "overdue",
      title: "Overdue",
      hint: "These needed attention already — clear them first.",
      rows: groups.overdue,
      danger: true,
    },
    {
      key: "today",
      title: "Due today",
      hint: "On the list before the day ends.",
      rows: groups.today,
      danger: false,
    },
    {
      key: "upcoming",
      title: "Upcoming",
      hint: "Due in the next 7 days.",
      rows: groups.upcoming,
      danger: false,
    },
    {
      key: "later",
      title: "Later",
      hint: "Scheduled further out — nothing to do yet.",
      rows: groups.later,
      danger: false,
    },
  ].filter((section) => section.rows.length > 0);

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Follow-ups</p>
          <h1 className={ui.title}>
            Follow-ups, <em>never dropped.</em>
          </h1>
          <p className={ui.subtitle}>
            Every scheduled call, meeting and follow-up across{" "}
            {context.workspace.name} — oldest first, nothing slips.
          </p>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then reload
          this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          Something went wrong saving that follow-up. Please check the fields
          and try again.
        </div>
      )}

      <div className={ui.stats}>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Overdue</p>
          <p
            className={ui.statValue}
            style={groups.overdue.length > 0 ? { color: "#B42318" } : undefined}
          >
            {groups.overdue.length}
          </p>
          <p className={ui.statHint}>Waiting past their due time</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Due today</p>
          <p className={ui.statValue}>{groups.today.length}</p>
          <p className={ui.statHint}>To clear before the day ends</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Upcoming this week</p>
          <p className={ui.statValue}>{groups.upcoming.length}</p>
          <p className={ui.statHint}>Due in the next 7 days</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Total open</p>
          <p className={ui.statValue}>{open.length}</p>
          <p className={ui.statHint}>Across every contact and deal</p>
        </div>
      </div>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Schedule a follow-up</h2>
        <p className={ui.panelHint}>
          Pick a contact, set the moment — it lands here and on the
          contact&apos;s timeline.
        </p>
        <form action={createFollowUp} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Contact *</span>
              <select className={ui.select} name="contact_id" required defaultValue="">
                <option value="" disabled>
                  Choose a contact
                </option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactName(contact as { first_name: string; last_name: string | null })}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Deal (optional)</span>
              <select className={ui.select} name="deal_id" defaultValue="">
                <option value="">No deal</option>
                {openDeals.map((deal) => (
                  <option key={deal.id} value={deal.id}>
                    {deal.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Type</span>
              <select className={ui.select} name="activity_type" defaultValue="follow_up">
                <option value="follow_up">Follow up</option>
                <option value="call">Call</option>
                <option value="meeting">Meeting</option>
                <option value="email">Email</option>
                <option value="task">Task</option>
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Due *</span>
              <input
                className={ui.input}
                type="datetime-local"
                name="due_at"
                required
              />
            </label>
          </div>
          <label className={ui.field}>
            <span className={ui.label}>Title *</span>
            <input
              className={ui.input}
              name="title"
              placeholder="Call to confirm the proposal, chase the invoice..."
              required
            />
          </label>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Add follow-up
            </button>
          </div>
        </form>
      </section>

      {!error && open.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>All caught up.</p>
          <p className={ui.emptyText}>
            No open follow-ups in this workspace. Schedule the next one above —
            or straight from a contact&apos;s page — and it will wait for you
            here.
          </p>
        </div>
      ) : (
        groupSections.map((section) => (
          <section
            key={section.key}
            className={ui.panel}
            style={
              section.danger
                ? { borderColor: "rgba(248, 113, 113, 0.35)" }
                : undefined
            }
          >
            <div className={ui.linkRow} style={{ gap: 10 }}>
              <h2
                className={ui.panelTitle}
                style={section.danger ? { color: "#B42318" } : undefined}
              >
                {section.title}
              </h2>
              <span
                className={`${ui.badge} ${section.danger ? ui.badgeRed : ""}`}
              >
                {section.rows.length}
              </span>
            </div>
            <p className={ui.panelHint}>{section.hint}</p>
            <div>
              {section.rows.map((activity) => (
                <FollowUpRow
                  key={activity.id}
                  activity={activity}
                  names={names}
                  startToday={startToday}
                  overdue={section.danger}
                />
              ))}
            </div>
          </section>
        ))
      )}

      {completed.length > 0 && (
        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>Recently completed</h2>
          <p className={ui.panelHint}>
            The last follow-ups this workspace closed out.
          </p>
          <div>
            {completed.map((activity) => {
              const badge = typeBadge(activity.activity_type);
              const contactLabel = activity.contact_id
                ? (names.contactById.get(activity.contact_id) ?? null)
                : null;
              return (
                <div key={activity.id} className={ui.listRow}>
                  <div className={ui.linkRow} style={{ flexWrap: "wrap" }}>
                    <span className={badge.cls}>{badge.label}</span>
                    <span>{activity.title}</span>
                    {contactLabel && activity.contact_id ? (
                      <Link
                        href={`/control/crm/contacts/${activity.contact_id}`}
                        style={linkStyle}
                      >
                        {contactLabel}
                      </Link>
                    ) : null}
                  </div>
                  <span className={ui.cellMuted}>
                    {activity.completed_at
                      ? `Done ${new Date(activity.completed_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}`
                      : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
