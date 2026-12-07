import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  addDays,
  entryMinutes,
  formatMinutes,
  formatMoney,
  mondayOf,
  monthEndOf,
  monthStartOf,
} from "@/lib/control/people";
import type { MemberType, WorkspaceRole } from "@/types/control/workspace";
import { updatePerson } from "../actions";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  forbidden:
    "Only workspace owners, admins and managers can edit people details.",
  "invalid-type": "Please choose a valid member type.",
  "invalid-department": "That department is not part of this workspace.",
  "invalid-capacity": "Capacity must be between 0 and 168 hours per week.",
  "invalid-rate": "The hourly rate must be zero or more.",
  "update-failed":
    "The changes could not be saved. If this keeps happening, the People migration (20261207007000) may not have run yet.",
};

const MEMBER_TYPE_OPTIONS: { value: MemberType; label: string }[] = [
  { value: "employee", label: "Employee" },
  { value: "freelancer", label: "Freelancer" },
  { value: "contractor", label: "Contractor" },
];

const CURRENCY_OPTIONS = ["EUR", "USD", "BDT"];

function roleBadgeClass(role: WorkspaceRole): string {
  switch (role) {
    case "owner":
      return ui.badgePurple;
    case "admin":
      return ui.badgeGreen;
    case "manager":
      return ui.badgeAmber;
    default:
      return "";
  }
}

function taskStatusBadge(status: string): string {
  switch (status) {
    case "in_progress":
      return `${ui.badge} ${ui.badgePurple}`;
    case "review":
      return `${ui.badge} ${ui.badgeAmber}`;
    case "blocked":
      return `${ui.badge} ${ui.badgeRed}`;
    default:
      return ui.badge;
  }
}

type MembershipRow = {
  id: string;
  user_id: string;
  role: WorkspaceRole;
  member_type?: MemberType;
  department_id?: string | null;
  capacity_hours?: number | string;
  hourly_rate_cents?: number | null;
  rate_currency?: string;
};

export default async function PersonDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { userId } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Membership row (people columns degrade gracefully if the
  // People migration has not run yet).
  let peopleReady = true;
  let membership: MembershipRow | null = null;
  const full = await supabase
    .from("workspace_members")
    .select(
      "id, user_id, role, member_type, department_id, capacity_hours, hourly_rate_cents, rate_currency"
    )
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (full.error) {
    peopleReady = false;
    const base = await supabase
      .from("workspace_members")
      .select("id, user_id, role")
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    membership = (base.data as MembershipRow | null) ?? null;
  } else {
    membership = (full.data as MembershipRow | null) ?? null;
  }

  if (!membership) notFound();

  const canEdit =
    context.role === "owner" ||
    context.role === "admin" ||
    context.role === "manager";
  const isSelf = userId === context.userId;

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", userId)
    .limit(1);
  const personName =
    (profileRows?.[0]?.full_name as string | null)?.trim() || "Team member";

  // Departments (for the current value + the edit form).
  const { data: departmentRows } = peopleReady
    ? await supabase
        .from("departments")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name")
    : { data: [] as { id: string; name: string }[] };
  const departments = (departmentRows ?? []) as { id: string; name: string }[];
  const departmentName = membership.department_id
    ? (departments.find((dept) => dept.id === membership.department_id)
        ?.name ?? "Department")
    : null;

  const today = new Date().toISOString().slice(0, 10);
  const weekStart = mondayOf(today);
  const weekEnd = addDays(weekStart, 6);
  const monthStart = monthStartOf(today);
  const monthEnd = monthEndOf(today);
  const nowMs = new Date().getTime();

  // Open tasks, projects, and time — independent, one round trip.
  const [
    { data: taskRows },
    { data: managedRows },
    { data: memberLinkRows },
    { data: weekStopped },
    { data: monthStopped },
    { data: runningRows },
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, status, priority, due_date, project_id, projects(name)")
      .eq("workspace_id", workspaceId)
      .eq("assigned_to", userId)
      .not("status", "in", "(done,cancelled)")
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(100),
    supabase
      .from("projects")
      .select("id, name, status")
      .eq("workspace_id", workspaceId)
      .eq("manager_id", userId)
      .order("name")
      .limit(100),
    supabase
      .from("project_members")
      .select("project_id")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .limit(100),
    supabase
      .from("time_entries")
      .select("minutes, started_at, logged_on")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .gte("logged_on", weekStart)
      .lte("logged_on", weekEnd)
      .not("minutes", "is", null)
      .limit(2000),
    supabase
      .from("time_entries")
      .select("minutes, started_at, logged_on")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .gte("logged_on", monthStart)
      .lte("logged_on", monthEnd)
      .not("minutes", "is", null)
      .limit(2000),
    supabase
      .from("time_entries")
      .select("minutes, started_at, logged_on")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .is("minutes", null)
      .limit(100),
  ]);

  type OpenTask = {
    id: string;
    title: string;
    status: string;
    priority: string;
    due_date: string | null;
    project_id: string;
    projects: { name: string } | null;
  };
  const openTasks = (taskRows ?? []) as unknown as OpenTask[];

  // Projects: managed ∪ member-of, fetched once by id.
  const memberProjectIds = (memberLinkRows ?? []).map(
    (row) => row.project_id as string
  );
  type ProjectRef = { id: string; name: string; status: string };
  const projectById = new Map<string, ProjectRef & { managed: boolean }>();
  for (const row of (managedRows ?? []) as ProjectRef[]) {
    projectById.set(row.id, { ...row, managed: true });
  }
  const extraIds = memberProjectIds.filter((id) => !projectById.has(id));
  if (extraIds.length > 0) {
    const { data: extraRows } = await supabase
      .from("projects")
      .select("id, name, status")
      .eq("workspace_id", workspaceId)
      .in("id", extraIds);
    for (const row of (extraRows ?? []) as ProjectRef[]) {
      projectById.set(row.id, { ...row, managed: false });
    }
  }
  const projects = [...projectById.values()].sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  // Time maths: stopped entries in range + running timers at
  // their elapsed-to-now value (a running timer counts towards
  // the week/month it was started in).
  const sumEntries = (
    rows: { minutes: number | null; started_at?: string | null }[] | null
  ) => (rows ?? []).reduce((sum, row) => sum + entryMinutes(row, nowMs), 0);
  let weekMinutes = sumEntries(weekStopped);
  let monthMinutes = sumEntries(monthStopped);
  for (const row of runningRows ?? []) {
    const elapsed = entryMinutes(row, nowMs);
    const loggedOn = row.logged_on as string;
    if (loggedOn >= weekStart && loggedOn <= weekEnd) weekMinutes += elapsed;
    if (loggedOn >= monthStart && loggedOn <= monthEnd) monthMinutes += elapsed;
  }

  const memberType: MemberType = membership.member_type ?? "employee";
  const rateCents = membership.hourly_rate_cents ?? null;
  const rateCurrency = membership.rate_currency ?? "EUR";
  const capacityHours = Number(membership.capacity_hours ?? 40) || 0;

  // Estimated pay: month minutes at the stored hourly rate.
  // Labelled an estimate everywhere it appears — actual pay
  // depends on approved hours, which this page does not track.
  const showPayEstimate =
    (memberType === "freelancer" || memberType === "contractor") &&
    rateCents != null;
  const estimatedPayCents = showPayEstimate
    ? Math.round((monthMinutes / 60) * (rateCents as number))
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Team / People</p>
          <h1 className={ui.title}>{personName}</h1>
          <p className={ui.subtitle}>
            {[
              isSelf ? "You" : null,
              isSelf ? context.email : null,
              departmentName,
            ]
              .filter(Boolean)
              .join(" · ") || "Workspace member"}
          </p>
        </div>
        <div className={ui.headerActions}>
          <span className={`${ui.badge} ${roleBadgeClass(membership.role)}`}>
            {membership.role}
          </span>
          <span className={ui.badge}>
            {MEMBER_TYPE_LABEL(memberType)}
          </span>
          <Link href="/control/team/people" className={ui.btnGhost}>
            ← All people
          </Link>
        </div>
      </header>

      {!peopleReady && (
        <div className={ui.notice}>
          People fields (type, department, capacity, rates) arrive with the
          People &amp; Projects migration — run
          supabase/migrations/20261207007000_people_projects.sql in the
          Supabase SQL Editor, then reload this page.
        </div>
      )}
      {query.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}
      {query.saved && (
        <div className={ui.notice}>Saved — the profile has been updated.</div>
      )}

      <div className={ui.stats}>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Open tasks</p>
          <p className={ui.statValue}>{openTasks.length}</p>
          <p className={ui.statHint}>assigned and not finished</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>This week</p>
          <p className={ui.statValue}>{formatMinutes(weekMinutes)}</p>
          <p className={ui.statHint}>
            of {capacityHours}h weekly capacity
          </p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>This month</p>
          <p className={ui.statValue}>{formatMinutes(monthMinutes)}</p>
          <p className={ui.statHint}>time logged in {monthLabel(today)}</p>
        </div>
        {estimatedPayCents != null && (
          <div className={ui.stat}>
            <p className={ui.statLabel}>Estimated pay this month</p>
            <p className={ui.statValue}>
              {formatMoney(estimatedPayCents, rateCurrency)}
            </p>
            <p className={ui.statHint}>
              Estimate: {formatMinutes(monthMinutes)} logged ×{" "}
              {formatMoney(rateCents as number, rateCurrency)}/h. Final pay
              depends on approved hours.
            </p>
          </div>
        )}
      </div>

      <div className={ui.grid2}>
        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>Open tasks</h2>
          <p className={ui.panelHint}>
            Everything currently on {personName}&apos;s plate.
          </p>
          {openTasks.length === 0 ? (
            <p className={ui.cellMuted}>No open tasks assigned.</p>
          ) : (
            <div>
              {openTasks.map((task) => (
                <div key={task.id} className={ui.listRow}>
                  <div className={ui.grow}>
                    <Link
                      href={`/control/projects/${task.project_id}/tasks/${task.id}`}
                    >
                      {task.title}
                    </Link>{" "}
                    <span className={ui.cellMuted}>
                      {task.projects?.name ?? "Project"}
                      {task.due_date ? ` · due ${task.due_date}` : ""}
                      {task.due_date && task.due_date < today
                        ? " · overdue"
                        : ""}
                    </span>
                  </div>
                  <span className={taskStatusBadge(task.status)}>
                    {task.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>Projects</h2>
          <p className={ui.panelHint}>
            Projects {personName} manages or is a member of.
          </p>
          {projects.length === 0 ? (
            <p className={ui.cellMuted}>Not on any project yet.</p>
          ) : (
            <div>
              {projects.map((project) => (
                <div key={project.id} className={ui.listRow}>
                  <div className={ui.grow}>
                    <Link href={`/control/projects/${project.id}`}>
                      {project.name}
                    </Link>{" "}
                    <span className={ui.cellMuted}>{project.status}</span>
                  </div>
                  {project.managed && (
                    <span className={ui.badge}>Manager</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {canEdit && peopleReady ? (
        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>People settings</h2>
          <p className={ui.panelHint}>
            Member type, department, weekly capacity and — for freelancers
            and contractors — the hourly rate used for pay estimates. Role
            changes stay on the Team page.
          </p>
          <form action={updatePerson} className={ui.form}>
            <input type="hidden" name="user_id" value={userId} />
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Member type</span>
                <select
                  className={ui.select}
                  name="member_type"
                  defaultValue={memberType}
                >
                  {MEMBER_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Department</span>
                <select
                  className={ui.select}
                  name="department_id"
                  defaultValue={membership.department_id ?? ""}
                >
                  <option value="">No department</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Capacity (hours / week)</span>
                <input
                  className={ui.input}
                  name="capacity_hours"
                  type="number"
                  min="0"
                  max="168"
                  step="0.5"
                  defaultValue={capacityHours || 40}
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Hourly rate (major units)</span>
                <input
                  className={ui.input}
                  name="hourly_rate"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Leave empty for no rate"
                  defaultValue={
                    rateCents != null ? String(rateCents / 100) : ""
                  }
                />
              </label>
            </div>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Rate currency</span>
                <select
                  className={ui.select}
                  name="rate_currency"
                  defaultValue={rateCurrency}
                >
                  {CURRENCY_OPTIONS.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Save people settings
              </button>
            </div>
          </form>
        </section>
      ) : (
        <div className={ui.notice}>
          {peopleReady
            ? "People settings are managed by the workspace owner, admins and managers."
            : "People settings unlock once the People migration has run."}
        </div>
      )}
    </main>
  );
}

function MEMBER_TYPE_LABEL(type: MemberType): string {
  switch (type) {
    case "freelancer":
      return "Freelancer";
    case "contractor":
      return "Contractor";
    default:
      return "Employee";
  }
}

function monthLabel(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
