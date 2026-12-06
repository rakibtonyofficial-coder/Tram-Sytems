import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES, type Project } from "@/types/control/projects";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { createProject } from "./actions";
import styles from "../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProjectRow = Project & { companies: { name: string } | null };

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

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
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Delivery"
        title="Projects"
        subtitle={`${projects.length} project${projects.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong saving that project. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <select className={styles.select} name="status" defaultValue={params.status ?? ""}>
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.buttonSecondary}>
            Filter
          </button>
          <Link href="/control/tasks" className={styles.muted} style={{ marginLeft: "auto" }}>
            Open My Work →
          </Link>
        </form>

        {projects.length === 0 && !error ? (
          <div className={styles.empty}>
            No projects yet. Create the first one below — client work, internal builds and growth sprints all live here.
          </div>
        ) : (
          <div className={styles.grid}>
            {projects.map((project) => {
              const p = progress.get(project.id) ?? { total: 0, done: 0 };
              const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <article key={project.id} className={styles.panel} style={{ marginBottom: 0 }}>
                  <span className={styles.badge}>{project.status}</span>
                  <h3 style={{ margin: "10px 0 4px" }}>
                    <Link href={`/control/projects/${project.id}`} style={{ color: "#fff", textDecoration: "none" }}>
                      {project.name}
                    </Link>
                  </h3>
                  <p className={styles.muted} style={{ margin: "0 0 10px" }}>
                    {project.companies?.name ?? "No client linked"}
                    {project.due_date ? ` · due ${project.due_date}` : ""}
                  </p>
                  <div style={{ background: "rgba(255,255,255,0.07)", borderRadius: 999, height: 8, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "linear-gradient(90deg,#8b5cf6,#b68aff)" }} />
                  </div>
                  <p className={styles.muted} style={{ margin: "8px 0 0" }}>
                    {p.done} of {p.total} tasks done · {pct}%
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Create a project</h2>
        <form action={createProject}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Project name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Client company
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Status
              <select className={styles.select} name="status" defaultValue="planning">
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Start date
              <input className={styles.input} name="start_date" type="date" />
            </label>
            <label className={styles.field}>
              Due date
              <input className={styles.input} name="due_date" type="date" />
            </label>
          </div>
          <label className={styles.field} style={{ marginBottom: 12 }}>
            Description
            <textarea className={styles.textarea} name="description" />
          </label>
          <button type="submit" className={styles.button}>
            Create project
          </button>
        </form>
      </section>
    </main>
  );
}
