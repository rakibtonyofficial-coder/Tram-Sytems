import Link from "next/link";
import { notFound } from "next/navigation";
import { PanelsTopLeft } from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import styles from "../../../ui/ui.module.css";
import {
  addBlueprintMilestone,
  addBlueprintSubtask,
  addBlueprintTask,
  createProjectFromTemplate,
  removeBlueprintMilestone,
  removeBlueprintSubtask,
  removeBlueprintTask,
  updateTemplateInfo,
} from "../actions";
import {
  parseBlueprint,
  TEMPLATE_TASK_PRIORITIES,
  type ProjectTemplate,
} from "../types";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "Give the template a name first.",
  "missing-task-title": "Give the blueprint task a title first.",
  "missing-subtask-title": "Give the subtask a title first.",
  "subtasks-create-failed":
    "The project and its tasks were created, but some subtasks could not be added. Open the project and add them manually.",
  "missing-milestone-name": "Give the blueprint milestone a name first.",
  "update-failed":
    "Something went wrong saving. Please check the fields and try again.",
  "project-create-failed":
    "The project could not be created. Please try again.",
  "tasks-create-failed":
    "The project was created, but its tasks could not be added. Open the project and add them manually.",
  "milestones-create-failed":
    "The project was created, but its milestones could not be added. Open the project and add them manually.",
};

function priorityBadge(priority: string): string {
  switch (priority) {
    case "urgent":
    case "high":
      return `${styles.badge} ${styles.badgeRed}`;
    case "medium":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "low":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function estimateLabel(minutes: number | null): string | null {
  if (minutes === null) return null;
  if (minutes < 60) return `${minutes}m est.`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours}h ${rest}m est.` : `${hours}h est.`;
}

export default async function ProjectTemplateDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;

  const { data, error } = await supabase
    .from("project_templates")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (error) {
    return (
      <div className={styles.page}>
        <div className={styles.notice}>
          The project templates are not live on Supabase yet. Run the projects
          depth migration (20261207003000_projects_depth.sql) in the Supabase
          SQL Editor, then reload this page.
        </div>
      </div>
    );
  }
  if (!data) {
    notFound();
  }

  const template = data as ProjectTemplate;
  const blueprint = parseBlueprint(template.blueprint);

  const { data: companies } = await supabase
    .from("companies")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name");

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <PanelsTopLeft size={19} aria-hidden />
          </span>
          <h1 className={styles.pageHeadTitle}>{template.name}</h1>
        </div>
        <div className={styles.headerActions}>
          <Link href="/control/projects/templates" className={styles.btnGhost}>
            ← All templates
          </Link>
          <a href="#use-template" className={styles.btnPrimary}>
            Use template
          </a>
        </div>
      </header>

      <p className={styles.summaryLine}>
        {blueprint.tasks.length} blueprint task
        {blueprint.tasks.length === 1 ? "" : "s"} ·{" "}
        {blueprint.milestones.length} milestone
        {blueprint.milestones.length === 1 ? "" : "s"} — dates are day
        offsets from a new project&apos;s start date.
      </p>

      {query.error && (
        <div className={styles.error}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Template details</h2>
        <p className={styles.panelHint}>
          The description is carried into every project created from this
          template.
        </p>
        <form action={updateTemplateInfo} className={styles.form}>
          <input type="hidden" name="id" value={template.id} />
          <label className={styles.field}>
            <span className={styles.label}>Template name *</span>
            <input
              className={styles.input}
              name="name"
              required
              defaultValue={template.name}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea
              className={styles.textarea}
              name="description"
              defaultValue={template.description ?? ""}
            />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Save details
            </button>
          </div>
        </form>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Task blueprint</h2>
        <p className={styles.panelHint}>
          Tasks every new project starts with, in order. Offset days count
          from the project&apos;s start date to the task&apos;s due date.
        </p>

        {blueprint.tasks.length === 0 ? (
          <p className={styles.cardMeta}>No blueprint tasks yet.</p>
        ) : (
          <div>
            {blueprint.tasks.map((task, index) => (
              <div key={index}>
                <div className={styles.listRow}>
                  <div>
                    <p className={styles.cardTitle}>{task.title}</p>
                    <p className={styles.cardMeta}>
                      Due day {task.offset_days}
                      {estimateLabel(task.estimate_minutes)
                        ? ` · ${estimateLabel(task.estimate_minutes)}`
                        : ""}
                      {task.description ? ` · ${task.description}` : ""}
                    </p>
                  </div>
                  <div className={styles.linkRow}>
                    <span className={priorityBadge(task.priority)}>
                      {task.priority}
                    </span>
                    <form action={removeBlueprintTask}>
                      <input type="hidden" name="template_id" value={template.id} />
                      <input type="hidden" name="index" value={index} />
                      <button
                        type="submit"
                        className={styles.btnQuietDanger}
                      >
                        Remove
                      </button>
                    </form>
                  </div>
                </div>
                <div style={{ margin: "4px 0 10px 22px" }}>
                  {task.subtasks.map((subtask, subIndex) => (
                    <div
                      key={subIndex}
                      className={styles.listRow}
                      style={{ padding: "6px 0" }}
                    >
                      <p className={styles.cardMeta}>
                        ↳ {subtask.title}
                      </p>
                      <form action={removeBlueprintSubtask}>
                        <input
                          type="hidden"
                          name="template_id"
                          value={template.id}
                        />
                        <input type="hidden" name="index" value={index} />
                        <input
                          type="hidden"
                          name="sub_index"
                          value={subIndex}
                        />
                        <button
                          type="submit"
                          className={styles.btnQuietDanger}
                        >
                          Remove
                        </button>
                      </form>
                    </div>
                  ))}
                  <form
                    action={addBlueprintSubtask}
                    className={styles.linkRow}
                    style={{ marginTop: 6 }}
                  >
                    <input
                      type="hidden"
                      name="template_id"
                      value={template.id}
                    />
                    <input type="hidden" name="index" value={index} />
                    <input
                      className={styles.input}
                      name="title"
                      required
                      placeholder="Add a subtask…"
                      aria-label={`Add a subtask to ${task.title}`}
                      style={{ maxWidth: 320 }}
                    />
                    <button
                      type="submit"
                      className={`${styles.btnGhost} ${styles.btnSmall}`}
                    >
                      + Subtask
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}

        <hr className={styles.divider} style={{ margin: "18px 0" }} />
        <form action={addBlueprintTask} className={styles.form}>
          <input type="hidden" name="template_id" value={template.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Task title *</span>
              <input className={styles.input} name="title" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Priority</span>
              <select
                className={styles.select}
                name="priority"
                defaultValue="medium"
              >
                {TEMPLATE_TASK_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Estimate (minutes)</span>
              <input
                className={styles.input}
                name="estimate_minutes"
                type="number"
                min={0}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Offset days (due)</span>
              <input
                className={styles.input}
                name="offset_days"
                type="number"
                min={0}
                defaultValue={0}
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea className={styles.textarea} name="description" />
          </label>
          <div>
            <button type="submit" className={styles.btnGhost}>
              Add task to blueprint
            </button>
          </div>
        </form>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Milestone blueprint</h2>
        <p className={styles.panelHint}>
          Milestones every new project starts with. Offset days count from the
          project&apos;s start date to the milestone&apos;s due date.
        </p>

        {blueprint.milestones.length === 0 ? (
          <p className={styles.cardMeta}>No blueprint milestones yet.</p>
        ) : (
          <div>
            {blueprint.milestones.map((milestone, index) => (
              <div key={index} className={styles.listRow}>
                <div>
                  <p className={styles.cardTitle}>{milestone.name}</p>
                  <p className={styles.cardMeta}>Due day {milestone.offset_days}</p>
                </div>
                <form action={removeBlueprintMilestone}>
                  <input type="hidden" name="template_id" value={template.id} />
                  <input type="hidden" name="index" value={index} />
                  <button
                    type="submit"
                    className={styles.btnQuietDanger}
                  >
                    Remove
                  </button>
                </form>
              </div>
            ))}
          </div>
        )}

        <hr className={styles.divider} style={{ margin: "18px 0" }} />
        <form action={addBlueprintMilestone} className={styles.form}>
          <input type="hidden" name="template_id" value={template.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Milestone name *</span>
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Offset days (due)</span>
              <input
                className={styles.input}
                name="offset_days"
                type="number"
                min={0}
                defaultValue={0}
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.btnGhost}>
              Add milestone to blueprint
            </button>
          </div>
        </form>
      </section>

      <section
        id="use-template"
        className={styles.plainSection}
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Create a project from this template</h2>
        <p className={styles.panelHint}>
          The project starts in Planning with every blueprint task and
          milestone. Pick a start date to give them due dates — without one,
          tasks are created undated.
        </p>
        <form action={createProjectFromTemplate} className={styles.form}>
          <input type="hidden" name="template_id" value={template.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Project name</span>
              <input
                className={styles.input}
                name="name"
                defaultValue={template.name}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Client company</span>
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Start date</span>
            <input className={styles.input} name="start_date" type="date" />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Create project
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
