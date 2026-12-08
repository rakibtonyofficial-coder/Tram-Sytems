import Link from "next/link";
import { PanelsTopLeft, Plus } from "lucide-react";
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
      <header className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <PanelsTopLeft size={19} aria-hidden />
          </span>
          <h1 className={styles.pageHeadTitle}>Templates</h1>
        </div>
        <div className={styles.headerActions}>
          <a href="#new-template" className={styles.btnPrimary}>
            <Plus size={15} aria-hidden /> New template
          </a>
        </div>
      </header>

      {!error && (
        <p className={styles.summaryLine}>
          <strong>{templates.length}</strong> template
          {templates.length === 1 ? "" : "s"} in {context.workspace.name} —
          reusable blueprints of tasks and milestones, dated from each new
          project&apos;s start.
        </p>
      )}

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
        <div className={styles.emptyPlain}>
          <p className={styles.emptyPlainTitle}>No templates yet</p>
          <p className={styles.emptyPlainText}>
            Create a blank template below, or turn a finished project into a
            template so the next one starts with the same tasks and milestones.
          </p>
          <a href="#new-template" className={styles.btnPrimary}>
            <Plus size={15} aria-hidden /> Create a template
          </a>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Tasks</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => {
                const subtaskCount = template.blueprint.tasks.reduce(
                  (sum, task) => sum + task.subtasks.length,
                  0
                );
                return (
                  <tr key={template.id}>
                    <td>
                      <Link
                        href={`/control/projects/templates/${template.id}`}
                      >
                        {template.name}
                      </Link>
                      {template.description && (
                        <div className={styles.cellMuted}>
                          {template.description}
                        </div>
                      )}
                    </td>
                    <td className={styles.cellMuted}>
                      {template.blueprint.tasks.length} task
                      {template.blueprint.tasks.length === 1 ? "" : "s"}
                      {subtaskCount > 0
                        ? ` · ${subtaskCount} subtask${subtaskCount === 1 ? "" : "s"}`
                        : ""}{" "}
                      · {template.blueprint.milestones.length} milestone
                      {template.blueprint.milestones.length === 1 ? "" : "s"}
                    </td>
                    <td className={styles.cellMuted}>
                      {formatDate(template.created_at)}
                    </td>
                    <td>
                      <div className={styles.linkRow}>
                        <Link
                          href={`/control/projects/templates/${template.id}`}
                          className={styles.btnQuiet}
                        >
                          Use
                        </Link>
                        <form action={duplicateTemplate}>
                          <input
                            type="hidden"
                            name="id"
                            value={template.id}
                          />
                          <button type="submit" className={styles.btnQuiet}>
                            Duplicate
                          </button>
                        </form>
                        <form action={deleteTemplate}>
                          <input
                            type="hidden"
                            name="id"
                            value={template.id}
                          />
                          <button
                            type="submit"
                            className={styles.btnQuietDanger}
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

      <section
        id="new-template"
        className={styles.plainSection}
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Create a template</h2>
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

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>
          Save a project as a template
        </h2>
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
  );
}
