import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUSES, type Task } from "@/types/control/projects";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { setTaskStatus } from "./actions";
import styles from "../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type TaskRow = Task & { projects: { name: string } | null };

function TaskList({ tasks, emptyText }: { tasks: TaskRow[]; emptyText: string }) {
  if (tasks.length === 0) {
    return <p className={styles.muted}>{emptyText}</p>;
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Task</th>
            <th>Project</th>
            <th>Priority</th>
            <th>Due</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>
                <Link href={`/control/projects/${task.project_id}/tasks/${task.id}`}>
                  {task.title}
                </Link>
                {task.parent_id && <div className={styles.muted}>subtask</div>}
              </td>
              <td>{task.projects?.name ?? "—"}</td>
              <td>
                <span className={styles.badge}>{task.priority}</span>
              </td>
              <td>{task.due_date ?? "—"}</td>
              <td>
                <form action={setTaskStatus}>
                  <input type="hidden" name="id" value={task.id} />
                  <select className={styles.select} name="status" defaultValue={task.status}>
                    {TASK_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>{" "}
                  <button type="submit" className={styles.buttonSecondary}>
                    Save
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function MyWorkPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("tasks")
    .select("*, projects(name)")
    .eq("workspace_id", context.workspace.id)
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(300);

  const tasks = (data ?? []) as TaskRow[];
  const today = new Date().toISOString().slice(0, 10);

  const open = tasks.filter((task) => task.status !== "done");
  const mine = open.filter((task) => task.assigned_to === context.userId);
  const overdue = open.filter((task) => task.due_date && task.due_date < today);
  const dueToday = open.filter((task) => task.due_date === today);
  const upcoming = open.filter((task) => task.due_date && task.due_date > today);
  const noDate = open.filter((task) => !task.due_date);
  const done = tasks.filter((task) => task.status === "done").slice(0, 20);

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Delivery"
        title="My Work"
        subtitle={`${open.length} open task${open.length === 1 ? "" : "s"} across ${context.workspace.name} · ${mine.length} assigned to you`}
      />

      {error && <CrmNotReadyNotice />}

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Assigned to me</h2>
        <TaskList tasks={mine} emptyText="Nothing assigned to you right now." />
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Overdue</h2>
        <TaskList tasks={overdue} emptyText="Nothing overdue. Clean slate." />
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Due today</h2>
        <TaskList tasks={dueToday} emptyText="Nothing due today." />
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Upcoming</h2>
        <TaskList tasks={upcoming} emptyText="No upcoming dated tasks." />
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>No due date</h2>
        <TaskList tasks={noDate} emptyText="Every open task has a date." />
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Recently done</h2>
        <TaskList tasks={done} emptyText="No completed tasks yet." />
      </section>
    </main>
  );
}
