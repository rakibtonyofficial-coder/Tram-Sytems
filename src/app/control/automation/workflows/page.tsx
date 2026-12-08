import Link from "next/link";
import { TRIGGERS } from "@/lib/control/automation-catalog";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_LIVE_MESSAGE,
  countActionNodes,
  toWorkflowRow,
  triggerLabel,
  type WorkflowRow,
} from "../lib";
import { createWorkflow } from "./actions";
import WorkflowsTable, { type WorkflowListRow } from "./workflows-table";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A workflow needs a name before it can be created.",
  "bad-trigger": "That trigger is not available.",
  "create-failed":
    "Something went wrong creating that workflow. Please try again.",
  "duplicate-failed":
    "Something went wrong duplicating that workflow. Please try again.",
  "delete-failed":
    "Something went wrong deleting that workflow. Only workspace owners, admins and managers can delete workflows.",
  "status-failed": "Something went wrong changing that workflow's status.",
  "not-found": "That workflow no longer exists.",
};

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const { data, error } = await supabase
    .from("automation_workflows")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .limit(200);

  const workflows: WorkflowRow[] = (
    (data ?? []) as Array<Record<string, unknown>>
  ).map(toWorkflowRow);

  // Runs in the last 30 days per workflow, counted from the
  // execution log (test runs excluded — the run_count column
  // never counts them either). There is no "enrollment" in an
  // event engine, so the list shows real run counts instead.
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - 30);
  const since = sinceDate.toISOString();
  const { data: recentRunRows } = await supabase
    .from("automation_executions")
    .select("workflow_id")
    .eq("workspace_id", workspaceId)
    .neq("status", "test")
    .gte("created_at", since)
    .limit(5000);
  const runs30d = new Map<string, number>();
  for (const run of (recentRunRows ?? []) as Array<{ workflow_id: string }>) {
    runs30d.set(run.workflow_id, (runs30d.get(run.workflow_id) ?? 0) + 1);
  }

  const listRows: WorkflowListRow[] = workflows.map((workflow) => ({
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    triggerLabel: triggerLabel(workflow.trigger_type),
    status: workflow.status,
    stepCount: countActionNodes(workflow.actions),
    runCount: workflow.run_count,
    runs30d: runs30d.get(workflow.id) ?? 0,
    failureCount: workflow.failure_count,
    lastRunAt: workflow.last_run_at,
    updatedAt: workflow.updated_at,
    createdAt: workflow.created_at,
  }));

  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["create-failed"])
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Automation / Workflows</p>
          <h1 className={ui.title}>
            Workflows, <em>your rules.</em>
          </h1>
          <p className={ui.subtitle}>
            {workflows.length} workflow{workflows.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name}. Drafts never run — activate a workflow
            to put it to work.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/automation/templates" className={ui.btnGhost}>
            Start from a template
          </Link>
          <Link href="/control/automation/logs" className={ui.btnGhost}>
            Execution logs
          </Link>
        </div>
      </header>

      {error && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      {workflows.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No workflows yet</p>
          <p className={ui.emptyText}>
            Create one below, or install a ready-made template and customise
            it in the builder.
          </p>
        </div>
      ) : (
        <WorkflowsTable rows={listRows} />
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>New workflow</h2>
        <p className={ui.panelHint}>
          Starts as a draft with no steps. You will add conditions and actions
          in the builder — the trigger cannot be changed afterwards, so pick
          the event that should set this workflow off.
        </p>
        <form action={createWorkflow} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Name</span>
              <input
                className={ui.input}
                name="name"
                placeholder="New lead follow-up"
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Trigger</span>
              <select
                className={ui.select}
                name="trigger_type"
                defaultValue="lead_created"
              >
                {TRIGGERS.map((trigger) => (
                  <option key={trigger.type} value={trigger.type}>
                    {trigger.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create workflow
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
