import Link from "next/link";
import { ACTION_MAP } from "@/lib/control/automation-catalog";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { NOT_LIVE_MESSAGE, triggerLabel } from "../lib";
import { installTemplate } from "./actions";
import { WORKFLOW_TEMPLATES, type WorkflowTemplate } from "./templates-data";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "unknown-template": "That template is not available.",
  "install-failed":
    "Something went wrong installing that template. Please try again.",
};

function summaryFor(template: WorkflowTemplate): string {
  const steps = template.actions
    .map((action) => ACTION_MAP[action.type]?.label ?? action.type)
    .join("  +  ");
  return `${triggerLabel(template.triggerType)}  →  ${steps}`;
}

export default async function WorkflowTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  // Only used for the not-live check and the installed counts.
  const { data: installedRows, error } = await supabase
    .from("automation_workflows")
    .select("name")
    .eq("workspace_id", context.workspace.id)
    .limit(500);
  const installedNames = ((installedRows ?? []) as Array<{ name: string }>).map(
    (row) => row.name,
  );

  const installedCountFor = (template: WorkflowTemplate): number =>
    installedNames.filter(
      (name) =>
        name === template.name || name.startsWith(`${template.name} (`),
    ).length;

  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["install-failed"])
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Automation / Templates</p>
          <h1 className={ui.title}>
            Templates, <em>ready to install.</em>
          </h1>
          <p className={ui.subtitle}>
            Proven starting points for {context.workspace.name}. Every card
            shows exactly what will be installed — trigger and steps, nothing
            hidden.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/automation/workflows" className={ui.btnGhost}>
            My workflows
          </Link>
        </div>
      </header>

      {error && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      <div className={ui.notice}>
        Templates install as <strong>drafts</strong>. Nothing runs the moment
        you install — open the workflow in the builder, review every step,
        adjust anything you like, then activate it when you are happy.
        Installing the same template twice is fine: the copy gets a numbered
        name.
      </div>

      <div className={ui.grid2}>
        {WORKFLOW_TEMPLATES.map((template) => {
          const installedCount = installedCountFor(template);
          return (
            <section key={template.slug} className={ui.panel}>
              <h2 className={ui.panelTitle}>{template.name}</h2>
              <p className={ui.panelHint}>{template.description}</p>
              <p
                className={ui.mono}
                style={{
                  fontSize: 12,
                  color: "var(--tc-purple-light)",
                  margin: "0 0 12px",
                }}
              >
                {summaryFor(template)}
              </p>
              {template.note && (
                <p className={ui.panelHint}>{template.note}</p>
              )}
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <form action={installTemplate}>
                  <input type="hidden" name="slug" value={template.slug} />
                  <button type="submit" className={ui.btnPrimary}>
                    Install
                  </button>
                </form>
                {installedCount > 0 && (
                  <span className={ui.badge}>
                    Installed {installedCount}×
                  </span>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
