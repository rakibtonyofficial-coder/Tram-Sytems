import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES, type Project } from "@/types/control/projects";
import { createProject } from "./actions";
import ComingSoonStrip from "../ui/coming-soon";
import SubmitButton from "../ui/submit-button";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProjectRow = Project & { companies: { name: string } | null };

function projectStatusBadge(status: Project["status"]): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

// Board columns use the widened status set from the
// projects-depth migration (the shared PROJECT_STATUSES list
// predates it and only drives the filter dropdown).
const BOARD_STATUS_ORDER = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string; view?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const view = params.view === "board" ? "board" : "list";

  let query = supabase
    .from("projects")
    .select("*, companies(name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (params.status && (PROJECT_STATUSES as readonly string[]).includes(params.status)) {
    query = query.eq("status", params.status);
  }

  const { data, error } = await query;
  const projects = (data ?? []) as ProjectRow[];

  // Task progress per project: one query, grouped in memory.
  const { data: taskRows } = await supabase
    .from("tasks")
    .select("project_id, status")
    .eq("workspace_id", context.workspace.id)
    .is("parent_id", null);

  const progress = new Map<string, { total: number; done: number }>();
  for (const row of taskRows ?? []) {
    const entry = progress.get(row.project_id) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (row.status === "done") entry.done += 1;
    progress.set(row.project_id, entry);
  }

  const { data: companies } = await supabase
    .from("companies")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Projects, <em>delivered.</em>
          </h1>
          <p className={styles.subtitle}>
            {projects.length} project{projects.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/control/tasks" className={styles.btnGhost}>
            Open My Work →
          </Link>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}
      {params.error && (
        <div className={styles.error}>
          Something went wrong saving that project. Please check the fields and
          try again.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <form method="get" className={styles.toolbar}>
            <input type="hidden" name="view" value={view} />
            <select
              className={styles.select}
              name="status"
              defaultValue={params.status ?? ""}
            >
              <option value="">All statuses</option>
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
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
          <span className={styles.grow} />
          <Link
            href={`/control/projects?view=list${
              params.status ? `&status=${params.status}` : ""
            }`}
            className={
              view === "list"
                ? `${styles.btnPrimary} ${styles.btnSmall}`
                : `${styles.btnGhost} ${styles.btnSmall}`
            }
          >
            List
          </Link>
          <Link
            href={`/control/projects?view=board${
              params.status ? `&status=${params.status}` : ""
            }`}
            className={
              view === "board"
                ? `${styles.btnPrimary} ${styles.btnSmall}`
                : `${styles.btnGhost} ${styles.btnSmall}`
            }
          >
            Board
          </Link>
        </div>
      </section>

      {projects.length === 0 && !error ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No projects yet</p>
          <p className={styles.emptyText}>
            Create the first one below — client work, internal builds and
            growth sprints all live here.
          </p>
        </div>
      ) : view === "board" ? (
        <div className={styles.board}>
          {BOARD_STATUS_ORDER.map((status) => {
            const columnProjects = projects.filter(
              (project) => project.status === status
            );
            return (
              <section key={status} className={styles.column}>
                <header className={styles.columnHead}>
                  <h3 className={styles.columnTitle}>{status}</h3>
                  <span className={styles.columnMeta}>
                    {columnProjects.length}
                  </span>
                </header>
                {columnProjects.map((project) => {
                  const p = progress.get(project.id) ?? { total: 0, done: 0 };
                  const pct =
                    p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
                  return (
                    <article key={project.id} className={styles.card}>
                      <p className={styles.cardTitle}>
                        <Link
                          href={`/control/projects/${project.id}`}
                          style={{ color: "inherit", textDecoration: "none" }}
                        >
                          {project.name}
                        </Link>
                      </p>
                      <p className={styles.cardMeta}>
                        {project.companies?.name ?? "No client linked"}
                        {project.due_date ? ` · due ${project.due_date}` : ""}
                      </p>
                      <div
                        className={styles.progressTrack}
                        style={{ marginTop: 10 }}
                      >
                        <div
                          className={styles.progressFill}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className={styles.cardMeta} style={{ marginTop: 6 }}>
                        {p.done} of {p.total} tasks done · {pct}%
                      </p>
                    </article>
                  );
                })}
                {columnProjects.length === 0 && (
                  <p
                    className={styles.cardMeta}
                    style={{ textAlign: "center", padding: "10px 0" }}
                  >
                    No projects here.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={styles.grid3}>
          {projects.map((project) => {
            const p = progress.get(project.id) ?? { total: 0, done: 0 };
            const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
            return (
              <article key={project.id} className={styles.panel}>
                <span className={projectStatusBadge(project.status)}>
                  {project.status}
                </span>
                <h3
                  className={styles.panelTitle}
                  style={{ marginTop: 12, fontSize: 17 }}
                >
                  <Link
                    href={`/control/projects/${project.id}`}
                    style={{ color: "inherit", textDecoration: "none" }}
                  >
                    {project.name}
                  </Link>
                </h3>
                <p className={styles.cardMeta}>
                  {project.companies?.name ?? "No client linked"}
                  {project.due_date ? ` · due ${project.due_date}` : ""}
                </p>
                <div
                  className={styles.progressTrack}
                  style={{ marginTop: 14 }}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className={styles.cardMeta} style={{ marginTop: 8 }}>
                  {p.done} of {p.total} tasks done · {pct}%
                </p>
              </article>
            );
          })}
        </div>
      )}

      <ComingSoonStrip />

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Create a project</h2>
        <p className={styles.panelHint}>
          Set up the engagement, link the client company and start adding
          tasks.
        </p>
        <form action={createProject} className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Project name *</span>
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Client company</span>
              <select
                className={styles.select}
                name="company_id"
                defaultValue=""
              >
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Status</span>
              <select
                className={styles.select}
                name="status"
                defaultValue="planning"
              >
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Start date</span>
              <input className={styles.input} name="start_date" type="date" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Due date</span>
              <input className={styles.input} name="due_date" type="date" />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea className={styles.textarea} name="description" />
          </label>
          <div>
            <SubmitButton label="Create project" />
          </div>
        </form>
      </section>
    </div>
  );
}
