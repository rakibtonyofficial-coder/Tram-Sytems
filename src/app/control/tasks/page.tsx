import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  TASK_STATUSES,
  type Task,
  type TaskPriority,
} from "@/types/control/projects";
import { setTaskStatus } from "./actions";
import QuickAddTask, { type QuickAddProjectOption } from "./quick-add-task";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type TaskRow = Task & { projects: { name: string } | null };

const PRIORITY_CLASS: Record<TaskPriority, string> = {
  low: styles.badge,
  medium: `${styles.badge} ${styles.badgePurple}`,
  high: `${styles.badge} ${styles.badgeAmber}`,
  urgent: `${styles.badge} ${styles.badgeRed}`,
};

function TaskList({
  tasks,
  emptyText,
}: {
  tasks: TaskRow[];
  emptyText: string;
}) {
  if (tasks.length === 0) {
    return <p className={styles.cardMeta}>{emptyText}</p>;
  }
  return (
    <div>
      {tasks.map((task) => (
        <div key={task.id} className={styles.listRow}>
          <div>
            <Link
              href={`/control/projects/${task.project_id}/tasks/${task.id}`}
              style={{
                color: "var(--tc-text)",
                fontWeight: 600,
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              {task.title}
            </Link>
            <p className={styles.cardMeta} style={{ marginTop: 3 }}>
              {task.projects?.name ?? "—"}
              {task.parent_id ? " · subtask" : ""}
              {task.due_date ? ` · due ${task.due_date}` : ""}
            </p>
          </div>
          <form action={setTaskStatus} className={styles.linkRow}>
            <input type="hidden" name="id" value={task.id} />
            <span className={PRIORITY_CLASS[task.priority]}>
              {task.priority}
            </span>
            <select
              className={styles.select}
              name="status"
              defaultValue={task.status}
              style={{ width: "auto" }}
            >
              {TASK_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Save
            </button>
          </form>
        </div>
      ))}
    </div>
  );
}

function Section({
  title,
  count,
  countBadge,
  children,
}: {
  title: string;
  count: number;
  countBadge?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.linkRow} style={{ marginBottom: 10 }}>
        <h2 className={styles.panelTitle} style={{ margin: 0 }}>
          {title}
        </h2>
        {count > 0 && (
          <span className={countBadge ?? styles.badge}>{count}</span>
        )}
      </div>
      {children}
    </section>
  );
}

export default async function MyWorkPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  // Tasks and the quick-add bar's project options are independent.
  const [{ data, error }, { data: projectData }] = await Promise.all([
    supabase
      .from("tasks")
      .select("*, projects(name)")
      .eq("workspace_id", context.workspace.id)
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(300),
    supabase
      .from("projects")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("name", { ascending: true })
      .limit(200),
  ]);

  const tasks = (data ?? []) as TaskRow[];
  const projectOptions = (projectData ?? []) as QuickAddProjectOption[];
  const today = new Date().toISOString().slice(0, 10);

  const open = tasks.filter((task) => task.status !== "done");
  const mine = open.filter((task) => task.assigned_to === context.userId);
  const overdue = open.filter((task) => task.due_date && task.due_date < today);
  const dueToday = open.filter((task) => task.due_date === today);
  const upcoming = open.filter((task) => task.due_date && task.due_date > today);
  const noDate = open.filter((task) => !task.due_date);
  const done = tasks.filter((task) => task.status === "done").slice(0, 20);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            My <em>Work</em>
          </h1>
          <p className={styles.subtitle}>
            {open.length} open task{open.length === 1 ? "" : "s"} across{" "}
            {context.workspace.name} · {mine.length} assigned to you
          </p>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}

      <QuickAddTask projects={projectOptions} />

      <Section title="Assigned to me" count={mine.length}>
        <TaskList tasks={mine} emptyText="Nothing assigned to you right now." />
      </Section>

      <Section
        title="Overdue"
        count={overdue.length}
        countBadge={`${styles.badge} ${styles.badgeRed}`}
      >
        <TaskList tasks={overdue} emptyText="Nothing overdue. Clean slate." />
      </Section>

      <Section
        title="Due today"
        count={dueToday.length}
        countBadge={`${styles.badge} ${styles.badgeAmber}`}
      >
        <TaskList tasks={dueToday} emptyText="Nothing due today." />
      </Section>

      <Section title="Upcoming" count={upcoming.length}>
        <TaskList tasks={upcoming} emptyText="No upcoming dated tasks." />
      </Section>

      <Section title="No due date" count={noDate.length}>
        <TaskList tasks={noDate} emptyText="Every open task has a date." />
      </Section>

      <Section
        title="Recently done"
        count={done.length}
        countBadge={`${styles.badge} ${styles.badgeGreen}`}
      >
        <TaskList tasks={done} emptyText="No completed tasks yet." />
      </Section>
    </div>
  );
}
