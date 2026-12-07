import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import styles from "../../ui/ui.module.css";
import { deleteMilestone, toggleMilestoneComplete } from "./actions";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type MilestoneRow = {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  due_date: string | null;
  completed_at: string | null;
  position: number;
  created_at: string;
  projects: {
    name: string;
    manager_id: string | null;
    created_by: string;
  } | null;
};

const FILTERS = [
  { value: "", label: "All milestones" },
  { value: "open", label: "Open" },
  { value: "completed", label: "Completed" },
  { value: "overdue", label: "Overdue" },
] as const;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function weekAheadIso(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function ProjectMilestonesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const today = todayIso();
  const weekAhead = weekAheadIso();

  const { data, error } = await supabase
    .from("project_milestones")
    .select(
      "id, project_id, name, description, due_date, completed_at, position, created_at, projects(name, manager_id, created_by)"
    )
    .eq("workspace_id", context.workspace.id)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("position", { ascending: true })
    .limit(500);

  const milestones = (data ?? []) as unknown as MilestoneRow[];

  const isOverdue = (m: MilestoneRow) =>
    !m.completed_at && m.due_date !== null && m.due_date < today;

  const stats = {
    total: milestones.length,
    completed: milestones.filter((m) => m.completed_at).length,
    overdue: milestones.filter(isOverdue).length,
    dueThisWeek: milestones.filter(
      (m) =>
        !m.completed_at &&
        m.due_date !== null &&
        m.due_date >= today &&
        m.due_date <= weekAhead
    ).length,
  };

  // Owner names: project manager first, else the project's creator.
  const ownerIds = Array.from(
    new Set(
      milestones
        .map((m) => m.projects?.manager_id ?? m.projects?.created_by ?? null)
        .filter((value): value is string => Boolean(value))
    )
  );
  const ownerNames = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", ownerIds);
    for (const profile of profiles ?? []) {
      ownerNames.set(
        profile.id as string,
        (profile.full_name as string | null)?.trim() || "Team member"
      );
    }
  }

  const activeFilter = FILTERS.some((f) => f.value === params.filter)
    ? (params.filter ?? "")
    : "";
  const visible = milestones.filter((m) => {
    if (activeFilter === "open") return !m.completed_at;
    if (activeFilter === "completed") return Boolean(m.completed_at);
    if (activeFilter === "overdue") return isOverdue(m);
    return true;
  });

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Milestones, <em>hit the marks.</em>
          </h1>
          <p className={styles.subtitle}>
            Every milestone across {context.workspace.name}&apos;s projects,
            soonest due first.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/control/projects" className={styles.btnGhost}>
            ← All projects
          </Link>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The project milestones are not live on Supabase yet. Run the projects
          depth migration (20261207003000_projects_depth.sql) in the Supabase
          SQL Editor, then reload this page.
        </div>
      )}
      {params.error && (
        <div className={styles.error}>
          Something went wrong updating that milestone. Please try again.
        </div>
      )}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Total milestones</p>
          <p className={styles.statValue}>{stats.total}</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Completed</p>
          <p className={styles.statValue}>{stats.completed}</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Overdue</p>
          <p className={styles.statValue}>{stats.overdue}</p>
          <p className={styles.statHint}>Open and past their due date</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Due this week</p>
          <p className={styles.statValue}>{stats.dueThisWeek}</p>
          <p className={styles.statHint}>Due in the next 7 days</p>
        </div>
      </div>

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <select
            className={styles.select}
            name="filter"
            defaultValue={activeFilter}
          >
            {FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Filter
          </button>
        </form>
      </section>

      {visible.length === 0 && !error ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>
            {activeFilter ? "No milestones match this filter" : "No milestones yet"}
          </p>
          <p className={styles.emptyText}>
            Milestones appear here as projects gain them — create a project
            from a template with milestones, or add them from a project.
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Milestone</th>
                <th>Project</th>
                <th>Owner</th>
                <th>Due date</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((milestone) => {
                const overdue = isOverdue(milestone);
                const ownerId =
                  milestone.projects?.manager_id ??
                  milestone.projects?.created_by ??
                  null;
                return (
                  <tr key={milestone.id}>
                    <td>
                      <span className={styles.cellStrong}>{milestone.name}</span>
                      {milestone.description && (
                        <div className={styles.cellMuted}>
                          {milestone.description}
                        </div>
                      )}
                    </td>
                    <td>
                      <Link href={`/control/projects/${milestone.project_id}`}>
                        {milestone.projects?.name ?? "Project"}
                      </Link>
                    </td>
                    <td className={styles.cellMuted}>
                      {ownerId
                        ? (ownerNames.get(ownerId) ?? "Team member")
                        : "—"}
                    </td>
                    <td>
                      {milestone.due_date ? (
                        <span
                          style={
                            overdue
                              ? { color: "#fca5a5", fontWeight: 600 }
                              : undefined
                          }
                        >
                          {formatDate(milestone.due_date)}
                          {overdue ? " · overdue" : ""}
                        </span>
                      ) : (
                        <span className={styles.cellMuted}>No date</span>
                      )}
                    </td>
                    <td>
                      {milestone.completed_at ? (
                        <span
                          className={`${styles.badge} ${styles.badgeGreen}`}
                        >
                          Completed {formatTimestamp(milestone.completed_at)}
                        </span>
                      ) : (
                        <span
                          className={
                            overdue
                              ? `${styles.badge} ${styles.badgeRed}`
                              : `${styles.badge} ${styles.badgeAmber}`
                          }
                        >
                          {overdue ? "Overdue" : "Open"}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className={styles.linkRow}>
                        <form action={toggleMilestoneComplete}>
                          <input
                            type="hidden"
                            name="id"
                            value={milestone.id}
                          />
                          <button
                            type="submit"
                            className={`${styles.btnGhost} ${styles.btnSmall}`}
                          >
                            {milestone.completed_at ? "Reopen" : "Complete"}
                          </button>
                        </form>
                        <form action={deleteMilestone}>
                          <input
                            type="hidden"
                            name="id"
                            value={milestone.id}
                          />
                          <button
                            type="submit"
                            className={`${styles.btnDanger} ${styles.btnSmall}`}
                          >
                            Delete
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
