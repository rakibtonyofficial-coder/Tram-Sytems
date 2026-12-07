import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  actionLabel,
  formatDateTime,
  loadBuilderOptions,
  loadRecentEntities,
  parseActions,
  parseConditions,
  stepStatusBadge,
  toExecutionRow,
  triggerEntity,
  triggerLabel,
  workflowStatusBadge,
  type ExecutionRow,
} from "../../lib";
import { setWorkflowStatus } from "../actions";
import { runTest } from "./actions";
import WorkflowBuilder from "./builder";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A workflow needs a name before it can be saved.",
  "save-failed": "Something went wrong saving that workflow. Please try again.",
  "status-failed": "Something went wrong changing that workflow's status.",
  "test-failed":
    "The test could not run — the record may have been deleted, or the workflow is no longer available.",
  "test-no-entity": "Pick a record to test against first.",
};

export default async function WorkflowBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    saved?: string;
    version?: string;
    error?: string;
    issues?: string;
    installed?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;
  const workspaceId = context.workspace.id;

  const { data } = await supabase
    .from("automation_workflows")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!data) {
    notFound();
  }

  const row = data as Record<string, unknown>;
  const workflow = {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "Untitled workflow",
    description: typeof row.description === "string" ? row.description : "",
    trigger_type: typeof row.trigger_type === "string" ? row.trigger_type : "",
    trigger_config:
      row.trigger_config && typeof row.trigger_config === "object"
        ? (row.trigger_config as Record<string, unknown>)
        : {},
    status:
      row.status === "active" || row.status === "paused"
        ? (row.status as "active" | "paused")
        : ("draft" as const),
    version: Number(row.version ?? 1) || 1,
    run_count: Number(row.run_count ?? 0) || 0,
    failure_count: Number(row.failure_count ?? 0) || 0,
    last_run_at: typeof row.last_run_at === "string" ? row.last_run_at : null,
  };

  const entity = triggerEntity(workflow.trigger_type);
  const options = await loadBuilderOptions(supabase, workspaceId);
  const entities =
    entity !== "none"
      ? await loadRecentEntities(supabase, workspaceId, entity)
      : [];

  // Latest test run for this workflow, shown inline under the
  // test panel (full history lives in the logs).
  const { data: testRows } = await supabase
    .from("automation_executions")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("workflow_id", id)
    .eq("status", "test")
    .order("created_at", { ascending: false })
    .limit(1);
  const latestTest: ExecutionRow | null =
    testRows && testRows.length > 0
      ? toExecutionRow(testRows[0] as Record<string, unknown>)
      : null;

  const initialConditions = parseConditions(row.conditions);
  const initialActions = parseActions(row.actions);
  const frequency =
    typeof workflow.trigger_config.frequency === "string"
      ? workflow.trigger_config.frequency
      : "daily";

  const errorMessage =
    query.error && query.error !== "validation"
      ? (ERROR_MESSAGES[query.error] ?? ERROR_MESSAGES["save-failed"])
      : null;
  const validationIssues =
    query.error === "validation" && query.issues
      ? query.issues.split("\n").filter(Boolean)
      : [];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>
            Brand You Brain / Automation /{" "}
            <Link href="/control/automation/workflows">Workflows</Link>
          </p>
          <h1 className={ui.title}>
            {workflow.name} <em>— builder</em>
          </h1>
          <p className={ui.subtitle}>
            Trigger: {triggerLabel(workflow.trigger_type)} ·{" "}
            {workflow.run_count} run{workflow.run_count === 1 ? "" : "s"} ·{" "}
            {workflow.failure_count} failure
            {workflow.failure_count === 1 ? "" : "s"} · last run{" "}
            {formatDateTime(workflow.last_run_at)}
          </p>
        </div>
        <div className={ui.headerActions}>
          <span className={workflowStatusBadge(workflow.status)}>
            {workflow.status}
          </span>
          <span className={ui.badge}>Version {workflow.version}</span>
          {workflow.status === "active" ? (
            <form action={setWorkflowStatus}>
              <input type="hidden" name="id" value={workflow.id} />
              <input type="hidden" name="status" value="paused" />
              <input type="hidden" name="from" value="builder" />
              <button type="submit" className={ui.btnGhost}>
                Pause
              </button>
            </form>
          ) : (
            <form action={setWorkflowStatus}>
              <input type="hidden" name="id" value={workflow.id} />
              <input type="hidden" name="status" value="active" />
              <input type="hidden" name="from" value="builder" />
              <button type="submit" className={ui.btnPrimary}>
                Activate
              </button>
            </form>
          )}
          <Link
            href={`/control/automation/logs?workflow=${workflow.id}`}
            className={ui.btnGhost}
          >
            View logs
          </Link>
        </div>
      </header>

      {query.installed === "1" && (
        <div className={ui.notice}>
          Template installed as a draft. Review every step below, fix
          anything the validation panel flags, then activate it when you are
          ready — nothing runs until you do.
        </div>
      )}
      {query.saved === "1" && (
        <div className={ui.notice}>
          Saved. This workflow is now version {query.version ?? workflow.version}
          {workflow.status === "active"
            ? " — the new definition applies from the next run."
            : "."}
        </div>
      )}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}
      {validationIssues.length > 0 && (
        <div className={ui.error}>
          <strong>Could not save — fix these first:</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {validationIssues.map((issue, index) => (
              <li key={index} style={{ marginBottom: 4 }}>
                {issue}
              </li>
            ))}
          </ul>
        </div>
      )}
      {workflow.status !== "active" && (
        <div className={ui.notice}>
          This workflow is {workflow.status} — it will not run until it is
          activated. You can still build and test it.
        </div>
      )}

      <WorkflowBuilder
        workflowId={workflow.id}
        triggerType={workflow.trigger_type}
        entity={entity}
        initialName={workflow.name}
        initialDescription={workflow.description}
        initialFrequency={frequency}
        initialConditions={initialConditions}
        initialActions={initialActions}
        members={options.members}
        projects={options.projects}
        stages={options.stages}
      />

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Test this workflow</h2>
        {entity === "none" ? (
          <p className={ui.panelHint} style={{ margin: 0 }}>
            Scheduled workflows have no record to test against. To run this
            one for real, use “Run scheduled checks” on the{" "}
            <Link href="/control/automation">automation overview</Link> — it
            fires when its daily/weekly interval has elapsed.
          </p>
        ) : (
          <>
            <p className={ui.panelHint}>
              A test checks the conditions against a real record and lists
              what each step <em>would</em> do. It changes nothing — the only
              trace is a log entry marked “test”.
            </p>
            <form action={runTest} className={ui.form}>
              <input type="hidden" name="id" value={workflow.id} />
              <label className={ui.field}>
                <span className={ui.label}>
                  Test against a recent{" "}
                  {entity === "contact"
                    ? "contact / lead"
                    : entity}
                </span>
                <select
                  className={ui.select}
                  name="entity_id"
                  defaultValue={entities[0]?.id ?? ""}
                  disabled={entities.length === 0}
                >
                  {entities.length === 0 ? (
                    <option value="">No records to test against yet</option>
                  ) : (
                    entities.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <div>
                <button
                  type="submit"
                  className={ui.btnPrimary}
                  disabled={entities.length === 0}
                >
                  Run test
                </button>
              </div>
            </form>

            {latestTest && (
              <div style={{ marginTop: 20 }}>
                <hr className={ui.divider} />
                <p className={ui.panelTitle} style={{ fontSize: 13 }}>
                  Latest test — {formatDateTime(latestTest.created_at)}
                  {latestTest.entity_label
                    ? ` · against ${latestTest.entity_label}`
                    : ""}
                </p>
                <div style={{ marginTop: 8 }}>
                  {latestTest.steps.map((step, index) => (
                    <div key={index} className={ui.listRow}>
                      <div>
                        <span className={ui.cellStrong}>
                          {actionLabel(step.type)}
                        </span>
                        <div className={ui.cellMuted}>{step.detail}</div>
                      </div>
                      <span className={stepStatusBadge(step.status)}>
                        {step.status}
                      </span>
                    </div>
                  ))}
                </div>
                <p className={ui.panelHint} style={{ marginTop: 10 }}>
                  <Link
                    href={`/control/automation/logs?execution=${latestTest.id}`}
                  >
                    Open this test in the logs
                  </Link>
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
