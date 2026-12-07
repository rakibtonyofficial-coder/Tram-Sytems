import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import ManualEntryForm from "./manual-entry-form";
import TimerPanel, {
  type RunningTimer,
  type TimerTaskOption,
} from "./timer-panel";
import TimesheetGrid, {
  type GridEntry,
  type GridMember,
} from "./timesheet-grid";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type TaskRow = {
  id: string;
  title: string;
  project_id: string;
  assigned_to: string | null;
  status: string;
  projects: { name: string } | null;
};

type TimeEntryRow = {
  id: string;
  task_id: string;
  user_id: string;
  minutes: number | null;
  note: string | null;
  logged_on: string;
  started_at?: string | null;
  ended_at?: string | null;
  billable?: boolean;
  created_at: string;
  tasks: {
    title: string;
    project_id: string;
    projects: { name: string } | null;
  } | null;
};

const ENTRY_SELECT =
  "id, task_id, user_id, minutes, note, logged_on, started_at, ended_at, billable, created_at, tasks(title, project_id, projects(name))";
const LEGACY_ENTRY_SELECT =
  "id, task_id, user_id, minutes, note, logged_on, created_at, tasks(title, project_id, projects(name))";

const ERROR_MESSAGES: Record<string, string> = {
  "timer-not-live":
    "The live timer needs the Projects depth migration (20261207003000_projects_depth.sql) to be run first. Manual entries still work.",
  "invalid-task": "Choose a task in this workspace first.",
  "timer-failed": "The timer could not be started. Please try again.",
  "not-allowed": "You can only manage your own time entries.",
  "invalid-minutes": "Enter a duration of at least 1 minute.",
  "invalid-date": "Enter a valid date for the entry.",
  "entry-failed": "That entry could not be saved. Please try again.",
  "entry-not-found": "That entry no longer exists.",
};

const NOTICE_MESSAGES: Record<string, string> = {
  "timer-started": "Timer started.",
  "timer-stopped": "Timer stopped and the time was logged.",
  "entry-added": "Time entry added.",
  "entry-deleted": "Time entry deleted.",
};

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function isDateString(value: string | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function mondayOf(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  const diff = (date.getUTCDay() + 6) % 7; // days since Monday
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDate(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export default async function TimeTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const today = new Date().toISOString().slice(0, 10);
  const weekStart = mondayOf(isDateString(params.week) ? params.week : today);
  const weekEnd = addDays(weekStart, 6);

  // Open tasks and this week's entries are independent — fetch both in
  // one round trip. The legacy-column retry below still runs only when
  // the full select errors.
  const [{ data: taskData }, weekQuery] = await Promise.all([
    // Open tasks for the timer + manual-entry selects (done/cancelled
    // are not timeable). Mine first, then by project and title.
    supabase
      .from("tasks")
      .select("id, title, project_id, assigned_to, status, projects(name)")
      .eq("workspace_id", workspaceId)
      .neq("status", "done")
      .order("title", { ascending: true })
      .limit(300),
    // This week's stopped entries. The full select needs the Projects
    // depth columns (started_at / ended_at / billable).
    supabase
      .from("time_entries")
      .select(ENTRY_SELECT)
      .eq("workspace_id", workspaceId)
      .gte("logged_on", weekStart)
      .lte("logged_on", weekEnd)
      .not("minutes", "is", null)
      .order("logged_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  const openTasks = ((taskData ?? []) as unknown as TaskRow[])
    .filter((task) => task.status !== "cancelled")
    .sort((a, b) => {
      const aMine = a.assigned_to === context.userId ? 0 : 1;
      const bMine = b.assigned_to === context.userId ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      const byProject = (a.projects?.name ?? "").localeCompare(
        b.projects?.name ?? "",
      );
      return byProject !== 0 ? byProject : a.title.localeCompare(b.title);
    });

  const timerTaskOptions: TimerTaskOption[] = openTasks.map((task) => ({
    id: task.id,
    title: task.title,
    projectId: task.project_id,
    projectName: task.projects?.name ?? "—",
    mine: task.assigned_to === context.userId,
  }));

  // If the full select errored, the timer is not live yet and we retry
  // with the legacy column set.
  let timerReady = true;
  let weekData: unknown = weekQuery.data;
  if (weekQuery.error) {
    timerReady = false;
    const legacyQuery = await supabase
      .from("time_entries")
      .select(LEGACY_ENTRY_SELECT)
      .eq("workspace_id", workspaceId)
      .gte("logged_on", weekStart)
      .lte("logged_on", weekEnd)
      .not("minutes", "is", null)
      .order("logged_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500);
    weekData = legacyQuery.data;
  }
  const weekEntries = (weekData ?? []) as unknown as TimeEntryRow[];

  // Running timers across the workspace (minutes IS NULL = still running).
  let runningEntries: TimeEntryRow[] = [];
  if (timerReady) {
    const { data: runningData } = await supabase
      .from("time_entries")
      .select(ENTRY_SELECT)
      .eq("workspace_id", workspaceId)
      .is("minutes", null)
      .order("started_at", { ascending: true });
    runningEntries = (runningData ?? []) as unknown as TimeEntryRow[];
  }

  // Member display names, batched from profiles.
  const userIds = [
    ...new Set(
      [...weekEntries, ...runningEntries].map((entry) => entry.user_id),
    ),
  ];
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", userIds);
    for (const profile of profiles ?? []) {
      if (profile.full_name) nameById.set(profile.id, profile.full_name);
    }
  }
  const personName = (userId: string): string =>
    userId === context.userId
      ? "You"
      : (nameById.get(userId) ?? "Team member");

  const sumMinutes = (rows: TimeEntryRow[]) =>
    rows.reduce((sum, entry) => sum + (entry.minutes ?? 0), 0);
  const myMinutes = sumMinutes(
    weekEntries.filter((entry) => entry.user_id === context.userId),
  );
  const teamMinutes = sumMinutes(weekEntries);
  const billableMinutes = sumMinutes(
    weekEntries.filter((entry) => entry.billable !== false),
  );

  const myRunning = runningEntries.find(
    (entry) => entry.user_id === context.userId,
  );
  const runningProp: RunningTimer | null =
    myRunning && myRunning.started_at
      ? {
          id: myRunning.id,
          taskId: myRunning.task_id,
          taskTitle: myRunning.tasks?.title ?? "Task",
          projectId: myRunning.tasks?.project_id ?? "",
          projectName: myRunning.tasks?.projects?.name ?? "—",
          startedAt: myRunning.started_at,
        }
      : null;

  const canManageAny = ["owner", "admin", "manager"].includes(context.role);

  // Timesheet grid data. Rows: members who have entries this week
  // PLUS members with a running timer — exactly the user ids the
  // batched profile fetch above already resolved, so no extra
  // query waves. Entries: this week's stopped entries plus the
  // running ones (minutes IS NULL); the grid buckets them by
  // logged_on and counts running timers elapsed-to-now.
  const weekDays = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index),
  );
  const toGridEntry = (entry: TimeEntryRow): GridEntry => ({
    id: entry.id,
    userId: entry.user_id,
    taskId: entry.task_id,
    taskTitle: entry.tasks?.title ?? "Task",
    projectId: entry.tasks?.project_id ?? "",
    projectName: entry.tasks?.projects?.name ?? "—",
    minutes: entry.minutes ?? null,
    startedAt: entry.started_at ?? null,
    note: entry.note,
    loggedOn: entry.logged_on,
    billable: entry.billable !== false,
  });
  const gridEntries: GridEntry[] = [
    ...weekEntries.map(toGridEntry),
    ...runningEntries
      .filter(
        (entry) => !weekEntries.some((week) => week.id === entry.id),
      )
      .map(toGridEntry),
  ];
  const gridMembers: GridMember[] = userIds
    .map((userId) => ({ id: userId, name: personName(userId) }))
    .sort((a, b) => {
      const aMine = a.id === context.userId ? 0 : 1;
      const bMine = b.id === context.userId ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      return a.name.localeCompare(b.name);
    });
  const runningNames = runningEntries
    .slice(0, 3)
    .map((entry) => personName(entry.user_id))
    .join(", ");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Time <em>Tracking</em>
          </h1>
          <p className={styles.subtitle}>
            Week of {formatDate(weekStart)} – {formatDate(weekEnd)} ·{" "}
            {context.workspace.name}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link
            href={`/control/projects/time?week=${addDays(weekStart, -7)}`}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            ← Prev week
          </Link>
          <Link
            href="/control/projects/time"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            This week
          </Link>
          <Link
            href={`/control/projects/time?week=${addDays(weekStart, 7)}`}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Next week →
          </Link>
        </div>
      </header>

      {params.notice && NOTICE_MESSAGES[params.notice] && (
        <div className={styles.notice}>{NOTICE_MESSAGES[params.notice]}</div>
      )}
      {params.error && ERROR_MESSAGES[params.error] && (
        <div className={styles.error}>{ERROR_MESSAGES[params.error]}</div>
      )}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>My hours this week</p>
          <p className={styles.statValue}>{formatMinutes(myMinutes)}</p>
          <p className={styles.statHint}>logged by you, Mon–Sun</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Team hours this week</p>
          <p className={styles.statValue}>{formatMinutes(teamMinutes)}</p>
          <p className={styles.statHint}>
            {weekEntries.length} entr{weekEntries.length === 1 ? "y" : "ies"}{" "}
            across the workspace
          </p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Billable hours</p>
          <p className={styles.statValue}>{formatMinutes(billableMinutes)}</p>
          <p className={styles.statHint}>of team hours this week</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Running now</p>
          <p className={styles.statValue}>{runningEntries.length}</p>
          <p className={styles.statHint}>
            {runningEntries.length > 0
              ? runningNames +
                (runningEntries.length > 3
                  ? ` +${runningEntries.length - 3} more`
                  : "")
              : "no timers running"}
          </p>
        </div>
      </div>

      <div className={styles.grid2}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <TimerPanel
            running={runningProp}
            tasks={timerTaskOptions}
            timerReady={timerReady}
          />
          {runningEntries.length > 0 && (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Running now</h2>
              <div>
                {runningEntries.map((entry) => (
                  <div key={entry.id} className={styles.listRow}>
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {personName(entry.user_id)}
                      </span>
                      <p className={styles.cardMeta} style={{ marginTop: 3 }}>
                        {entry.tasks?.title ?? "Task"} ·{" "}
                        {entry.tasks?.projects?.name ?? "—"}
                      </p>
                    </div>
                    <span className={styles.cardMeta}>
                      since{" "}
                      {entry.started_at
                        ? new Date(entry.started_at).toLocaleTimeString(
                            "en-GB",
                            { hour: "2-digit", minute: "2-digit" },
                          )
                        : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <ManualEntryForm tasks={timerTaskOptions} today={today} />
      </div>

      <TimesheetGrid
        initialEntries={gridEntries}
        members={gridMembers}
        weekDays={weekDays}
        weekStart={weekStart}
        weekEnd={weekEnd}
        currentUserId={context.userId}
        canManageAny={canManageAny}
      />
    </div>
  );
}
