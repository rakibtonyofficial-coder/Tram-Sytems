import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import styles from "../../ui/ui.module.css";
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  saveProjectAsTemplate,
} from "./actions";
import { parseBlueprint, type ProjectTemplate } from "./types";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "Give the template a name first.",
  "missing-project": "Pick a project to copy first.",
  "project-not-found": "That project could not be found in this workspace.",
  "create-failed":
    "Something went wrong saving that template. Please check the fields and try again.",
  "not-live":
    "That template could not be loaded. If the projects depth migration has not run yet, the templates table is not live.",
};

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function ProjectTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("project_templates")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const templates = ((data ?? []) as ProjectTemplate[]).map((template) => ({
    ...template,
    blueprint: parseBlueprint(template.blueprint),
  }));

  // Projects power the "save existing project as template" picker.
  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const projects = projectRows ?? [];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Project templates, <em>start faster.</em>
          </h1>
          <p className={styles.subtitle}>
            {templates.length} template{templates.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name} — reusable blueprints of tasks and
            milestones, dated from each new project&apos;s start.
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
          The project templates are not live on Supabase yet. Run the projects
          depth migration (20261207003000_projects_depth.sql) in the Supabase
          SQL Editor, then reload this page.
        </div>
      )}
      {params.error && (
        <div className={styles.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}

      {templates.length === 0 && !error ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No templates yet</p>
          <p className={styles.emptyText}>
            Create a blank template below, or turn a finished project into a
            template so the next one starts with the same tasks and milestones.
          </p>
        </div>
      ) : (
        <div className={styles.grid3}>
          {templates.map((template) => (
            <article key={template.id} className={styles.panel}>
              <h3
                className={styles.panelTitle}
                style={{ fontSize: 17, marginBottom: 6 }}
              >
                <Link
                  href={`/control/projects/templates/${template.id}`}
                  style={{ color: "inherit", textDecoration: "none" }}
                >
                  {template.name}
                </Link>
              </h3>
              {template.description && (
                <p className={styles.cardMeta}>{template.description}</p>
              )}
              <p className={styles.cardMeta} style={{ marginTop: 10 }}>
                {template.blueprint.tasks.length} task
                {template.blueprint.tasks.length === 1 ? "" : "s"} ·{" "}
                {template.blueprint.tasks.reduce(
                  (sum, task) => sum + task.subtasks.length,
                  0
                )}{" "}
                subtask
                {template.blueprint.tasks.reduce(
                  (sum, task) => sum + task.subtasks.length,
                  0
                ) === 1
                  ? ""
                  : "s"}{" "}
                · {template.blueprint.milestones.length} milestone
                {template.blueprint.milestones.length === 1 ? "" : "s"} ·
                created {formatDate(template.created_at)}
              </p>
              <div
                className={styles.linkRow}
                style={{ marginTop: 16, flexWrap: "wrap" }}
              >
                <Link
                  href={`/control/projects/templates/${template.id}`}
                  className={`${styles.btnPrimary} ${styles.btnSmall}`}
                >
                  Use template
                </Link>
                <form action={duplicateTemplate}>
                  <input type="hidden" name="id" value={template.id} />
                  <button
                    type="submit"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                  >
                    Duplicate
                  </button>
                </form>
                <form action={deleteTemplate}>
                  <input type="hidden" name="id" value={template.id} />
                  <button
                    type="submit"
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                  >
                    Delete
                  </button>
                </form>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Create a template</h2>
          <p className={styles.panelHint}>
            Starts empty — add the blueprint tasks and milestones on the next
            screen.
          </p>
          <form action={createTemplate} className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Template name *</span>
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <textarea className={styles.textarea} name="description" />
            </label>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Create template
              </button>
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Save a project as a template</h2>
          <p className={styles.panelHint}>
            Copies the project&apos;s top-level tasks and milestones. Due dates
            become day offsets from the project&apos;s start date, so the
            blueprint fits any future start.
          </p>
          <form action={saveProjectAsTemplate} className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Project *</span>
              <select
                className={styles.select}
                name="project_id"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Choose a project
                </option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Template name</span>
              <input
                className={styles.input}
                name="name"
                placeholder="Defaults to the project name + template"
              />
            </label>
            <div>
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={projects.length === 0}
              >
                Save as template
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
