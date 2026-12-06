import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { rescheduleTask } from "./actions";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type CalTask = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  due_date: string | null;
  projects: { name: string } | null;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const CHIP_BACKGROUND: Record<string, string> = {
  todo: "rgba(255, 255, 255, 0.10)",
  in_progress: "rgba(168, 121, 255, 0.28)",
  review: "rgba(245, 197, 66, 0.22)",
  blocked: "rgba(248, 113, 113, 0.28)",
  done: "rgba(74, 222, 128, 0.20)",
  cancelled: "rgba(255, 255, 255, 0.05)",
};

const OVERDUE_BACKGROUND = "rgba(248, 113, 113, 0.32)";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function monthString(year: number, monthIndex: number): string {
  return `${year}-${pad(monthIndex + 1)}`;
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

function isOpenStatus(status: string): boolean {
  return status !== "done" && status !== "cancelled";
}

export default async function TaskCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { year, monthIndex } = parseMonth(params.month);
  const currentMonth = monthString(year, monthIndex);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Monday-first offset for the 1st of the month.
  const leadingBlanks = (new Date(year, monthIndex, 1).getDay() + 6) % 7;

  const prevDate = new Date(year, monthIndex - 1, 1);
  const nextDate = new Date(year, monthIndex + 1, 1);
  const prevMonth = monthString(prevDate.getFullYear(), prevDate.getMonth());
  const nextMonth = monthString(nextDate.getFullYear(), nextDate.getMonth());

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));

  const firstDay = `${currentMonth}-01`;
  const lastDay = `${currentMonth}-${pad(daysInMonth)}`;
  const today = new Date().toISOString().slice(0, 10);

  // Tasks dated inside this month.
  const { data: datedData, error } = await supabase
    .from("tasks")
    .select("id, project_id, title, status, due_date, projects(name)")
    .eq("workspace_id", context.workspace.id)
    .is("parent_id", null)
    .gte("due_date", firstDay)
    .lte("due_date", lastDay)
    .order("due_date", { ascending: true })
    .limit(500);

  const datedTasks = (datedData ?? []) as unknown as CalTask[];

  const tasksByDay = new Map<string, CalTask[]>();
  for (const task of datedTasks) {
    if (!task.due_date) continue;
    const list = tasksByDay.get(task.due_date) ?? [];
    list.push(task);
    tasksByDay.set(task.due_date, list);
  }

  // Open tasks for the reschedule panel — dated and undated alike.
  const { data: openData } = await supabase
    .from("tasks")
    .select("id, project_id, title, status, due_date, projects(name)")
    .eq("workspace_id", context.workspace.id)
    .is("parent_id", null)
    .not("status", "in", '("done","cancelled")')
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(500);

  const openTasks = (openData ?? []) as unknown as CalTask[];
  const undatedCount = openTasks.filter((task) => !task.due_date).length;

  const cells: (number | null)[] = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / Delivery</p>
          <h1 className={styles.title}>
            Task calendar, <em>by due date.</em>
          </h1>
          <p className={styles.subtitle}>
            Top-level tasks in {context.workspace.name} plotted on the day
            they are due. Overdue open tasks glow red.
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

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 6,
          }}
        >
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              style={{
                fontSize: 10,
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                color: "var(--tc-muted)",
                fontWeight: 700,
                padding: "4px 6px",
              }}
            >
              {day}
            </div>
          ))}

          {cells.map((day, index) => {
            if (day === null) {
              return <div key={`blank-${index}`} />;
            }
            const dateString = `${currentMonth}-${pad(day)}`;
            const dayTasks = tasksByDay.get(dateString) ?? [];
            const isToday = dateString === today;
            return (
              <div
                key={dateString}
                style={{
                  background: "var(--tc-panel)",
                  border: isToday
                    ? "1px solid rgba(168, 121, 255, 0.65)"
                    : "1px solid var(--tc-border)",
                  borderRadius: 12,
                  padding: 8,
                  minHeight: 104,
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: isToday ? "var(--tc-purple-light)" : "var(--tc-text)",
                  }}
                >
                  {day}
                  {isToday && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        marginLeft: 6,
                        color: "var(--tc-muted)",
                      }}
                    >
                      today
                    </span>
                  )}
                </div>
                {dayTasks.slice(0, 3).map((task) => {
                  const overdue =
                    isOpenStatus(task.status) && dateString < today;
                  return (
                    <Link
                      key={task.id}
                      href={`/control/projects/${task.project_id}/tasks/${task.id}`}
                      title={`${task.title} — ${task.projects?.name ?? ""}`}
                      style={{
                        display: "block",
                        fontSize: 11,
                        fontWeight: 600,
                        lineHeight: 1.35,
                        padding: "3px 6px",
                        borderRadius: 6,
                        marginTop: 4,
                        background: overdue
                          ? OVERDUE_BACKGROUND
                          : (CHIP_BACKGROUND[task.status] ??
                            CHIP_BACKGROUND.todo),
                        color:
                          task.status === "cancelled"
                            ? "var(--tc-muted)"
                            : "var(--tc-text)",
                        textDecoration: "none",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {task.title}
                    </Link>
                  );
                })}
                {dayTasks.length > 3 && (
                  <p
                    style={{
                      fontSize: 10,
                      color: "var(--tc-muted)",
                      margin: "4px 2px 0",
                    }}
                  >
                    +{dayTasks.length - 3} more
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Reschedule a task</h2>
        <p className={styles.panelHint}>
          Pick any open task and give it a new due date
          {undatedCount > 0
            ? ` — ${undatedCount} open task${undatedCount === 1 ? " has" : "s have"} no date yet and ${undatedCount === 1 ? "is" : "are"} listed as “(no date)” below`
            : ""}
          .
        </p>
        {openTasks.length === 0 ? (
          <p className={styles.cardMeta}>No open tasks to reschedule.</p>
        ) : (
          <form action={rescheduleTask} className={styles.toolbar}>
            <input type="hidden" name="month" value={currentMonth} />
            <select
              name="task_id"
              required
              defaultValue=""
              className={`${styles.select} ${styles.grow}`}
              aria-label="Task to reschedule"
            >
              <option value="" disabled>
                Choose a task…
              </option>
              {openTasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} — {task.projects?.name ?? "No project"} (
                  {task.due_date ?? "no date"})
                </option>
              ))}
            </select>
            <input
              type="date"
              name="due_date"
              required
              className={styles.input}
              aria-label="New due date"
            />
            <button
              type="submit"
              className={`${styles.btnPrimary} ${styles.btnSmall}`}
            >
              Reschedule
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
