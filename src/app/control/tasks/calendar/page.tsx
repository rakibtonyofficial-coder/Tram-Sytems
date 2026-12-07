import Link from "next/link";
import {
  assembleTaskViewTasks,
  loadOpenBlockerCounts,
  loadWorkspaceMembers,
  type TaskDataRow,
  type TimeDataRow,
} from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import CalendarClient, { type CalendarCell } from "./calendar-client";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function monthString(year: number, monthIndex: number): string {
  return `${year}-${pad(monthIndex + 1)}`;
}

function dateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseMonth(raw: string | undefined): { year: number; monthIndex: number } {
  const now = new Date();
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    const year = Number(raw.slice(0, 4));
    const month = Number(raw.slice(5, 7));
    if (month >= 1 && month <= 12) {
      return { year, monthIndex: month - 1 };
    }
  }
  return { year: now.getFullYear(), monthIndex: now.getMonth() };
}

export default async function TaskCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const { year, monthIndex } = parseMonth(params.month);

  const prevDate = new Date(year, monthIndex - 1, 1);
  const nextDate = new Date(year, monthIndex + 1, 1);
  const prevMonth = monthString(prevDate.getFullYear(), prevDate.getMonth());
  const nextMonth = monthString(nextDate.getFullYear(), nextDate.getMonth());

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));

  // Monday-first grid: 6 rows × 7 days, including the leading and
  // trailing spill days from the neighbouring months.
  const leadingBlanks = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const cells: CalendarCell[] = Array.from({ length: 42 }, (_, i) => {
    const date = new Date(year, monthIndex, 1 - leadingBlanks + i);
    return {
      date: dateString(date),
      day: date.getDate(),
      inMonth: date.getMonth() === monthIndex,
    };
  });
  const gridStart = cells[0].date;
  const gridEnd = cells[cells.length - 1].date;

  // Wave 1 (one parallel round trip): workspace projects, every
  // top-level task due inside the visible grid plus every undated
  // top-level task (they render in the strip under the grid), and
  // the workspace members.
  const [{ data: projectRows }, { data, error }, membersResult] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .limit(200),
      supabase
        .from("tasks")
        .select("*, projects(name)")
        .eq("workspace_id", workspaceId)
        .is("parent_id", null)
        .or(
          `and(due_date.gte.${gridStart},due_date.lte.${gridEnd}),due_date.is.null`
        )
        .order("due_date", { ascending: true })
        .order("position", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(1000),
      loadWorkspaceMembers(supabase, workspaceId),
    ]);

  const projects = (projectRows ?? []) as { id: string; name: string }[];
  const parentRows = (data ?? []) as unknown as TaskDataRow[];

  // Wave 2: subtasks of those parents (the modal shows them), then
  // time sums + open-blocker counts for every row in scope — all
  // batched, no per-task queries.
  let rows = parentRows;
  let timeRows: TimeDataRow[] = [];
  let blockerCounts = new Map<string, number>();
  if (parentRows.length > 0) {
    const { data: subData } = await supabase
      .from("tasks")
      .select("*")
      .eq("workspace_id", workspaceId)
      .in(
        "parent_id",
        parentRows.map((row) => row.id)
      )
      .order("position", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(2000);
    rows = [...parentRows, ...((subData ?? []) as unknown as TaskDataRow[])];

    const taskIds = rows.map((row) => row.id);
    const [entryResult, counts] = await Promise.all([
      supabase
        .from("time_entries")
        .select("task_id, user_id, minutes, started_at")
        .eq("workspace_id", workspaceId)
        .in("task_id", taskIds)
        .limit(5000),
      loadOpenBlockerCounts(supabase, workspaceId, taskIds),
    ]);
    timeRows = (entryResult.data ?? []) as TimeDataRow[];
    blockerCounts = counts;
  }

  const tasks = assembleTaskViewTasks(rows, timeRows, blockerCounts);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Task calendar, <em>by due date.</em>
          </h1>
          <p className={styles.subtitle}>
            Top-level tasks in {context.workspace.name} plotted on the day
            they are due. Drag a chip to move its due date, click it to open
            the task, or click a day to add one. Tasks with no due date do
            not appear on the grid — they sit in the strip under it.
          </p>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The project tables are not live on Supabase yet. Run the projects
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}

      <section className={styles.panel}>
        <div
          className={styles.linkRow}
          style={{ justifyContent: "space-between", marginBottom: 14 }}
        >
          <Link
            href={`/control/tasks/calendar?month=${prevMonth}`}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            ← Previous
          </Link>
          <h2 className={styles.panelTitle} style={{ margin: 0 }}>
            {monthLabel}
          </h2>
          <div className={styles.linkRow}>
            <Link
              href="/control/tasks/calendar"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Today
            </Link>
            <Link
              href={`/control/tasks/calendar?month=${nextMonth}`}
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Next →
            </Link>
          </div>
        </div>

        {!error ? (
          <CalendarClient
            initialTasks={tasks}
            members={membersResult.members}
            currentUserId={context.userId}
            projects={projects}
            cells={cells}
            weekdays={WEEKDAYS}
          />
        ) : null}
      </section>
    </div>
  );
}
