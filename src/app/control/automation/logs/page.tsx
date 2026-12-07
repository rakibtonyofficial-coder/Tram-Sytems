import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_LIVE_MESSAGE,
  actionLabel,
  executionStatusBadge,
  formatDateTime,
  formatDuration,
  stepStatusBadge,
  toExecutionRow,
  triggerLabel,
  type ExecutionRow,
} from "../lib";
import { retryFailedExecution } from "./actions";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "success", label: "Success" },
  { value: "partial", label: "Partial" },
  { value: "failed", label: "Failed" },
  { value: "skipped", label: "Skipped" },
  { value: "test", label: "Test" },
];

function stepsSummary(execution: ExecutionRow): string {
  if (execution.steps.length === 0) return "No steps recorded";
  const ok = execution.steps.filter((step) => step.status === "success").length;
  return `${ok}/${execution.steps.length} steps ok`;
}

export default async function ExecutionLogsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workflow?: string;
    status?: string;
    execution?: string;
    retried?: string;
    succeeded?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const workflowFilter = params.workflow ?? "";
  const statusFilter = params.status ?? "";

  const { data: workflowRows } = await supabase
    .from("automation_workflows")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true })
    .limit(200);
  const workflowOptions = (workflowRows ?? []) as Array<{
    id: string;
    name: string;
  }>;

  let query = supabase
    .from("automation_executions")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (workflowFilter) query = query.eq("workflow_id", workflowFilter);
  if (statusFilter) query = query.eq("status", statusFilter);
  const { data, error } = await query;

  const executions: ExecutionRow[] = (
    (data ?? []) as Array<Record<string, unknown>>
  ).map(toExecutionRow);

  // Detail view: the execution named in ?execution=, loaded
  // on its own so it renders even when the filters above
  // would exclude it from the table.
  let detail: ExecutionRow | null = null;
  if (params.execution) {
    const { data: detailRow } = await supabase
      .from("automation_executions")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("id", params.execution)
      .maybeSingle();
    if (detailRow) {
      detail = toExecutionRow(detailRow as Record<string, unknown>);
    }
  }

  const detailHref = (execution: ExecutionRow): string => {
    const search = new URLSearchParams();
    if (workflowFilter) search.set("workflow", workflowFilter);
    if (statusFilter) search.set("status", statusFilter);
    search.set("execution", execution.id);
    return `/control/automation/logs?${search.toString()}`;
  };

  const retried = params.retried ? Number.parseInt(params.retried, 10) || 0 : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Automation / Logs</p>
          <h1 className={ui.title}>
            Execution logs, <em>every run on record.</em>
          </h1>
          <p className={ui.subtitle}>
            The latest {executions.length} run{executions.length === 1 ? "" : "s"}
            {workflowFilter || statusFilter ? " matching the filters" : ""} in{" "}
            {context.workspace.name}. Test runs are labelled “test” and never
            changed any data.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/automation/workflows" className={ui.btnGhost}>
            Workflows
          </Link>
        </div>
      </header>

      {error && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}
      {retried !== null &&
        (retried > 0 ? (
          <div className={ui.notice}>
            Retry complete: {retried} failed step{retried === 1 ? "" : "s"}{" "}
            re-run, {params.succeeded ?? "0"} succeeded this time. The retry
            is the newest log entry below.
          </div>
        ) : (
          <div className={ui.notice}>
            Nothing was retried — the failed steps could not be re-run (the
            workflow or the record may have changed since). Open the original
            log entry to see the error details.
          </div>
        ))}

      <section className={ui.panel}>
        <form method="get" className={ui.toolbar}>
          <label className={ui.field} style={{ minWidth: 220 }}>
            <span className={ui.label}>Workflow</span>
            <select
              className={ui.select}
              name="workflow"
              defaultValue={workflowFilter}
            >
              <option value="">All workflows</option>
              {workflowOptions.map((workflow) => (
                <option key={workflow.id} value={workflow.id}>
                  {workflow.name}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field} style={{ minWidth: 180 }}>
            <span className={ui.label}>Status</span>
            <select
              className={ui.select}
              name="status"
              defaultValue={statusFilter}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div style={{ alignSelf: "flex-end" }}>
            <button type="submit" className={ui.btnPrimary}>
              Filter
            </button>
          </div>
          {(workflowFilter || statusFilter) && (
            <div style={{ alignSelf: "flex-end" }}>
              <Link href="/control/automation/logs" className={ui.btnGhost}>
                Clear
              </Link>
            </div>
          )}
        </form>
      </section>

      {executions.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No executions match</p>
          <p className={ui.emptyText}>
            When a workflow runs — on a real event, in a sweep, or as a test —
            the run is recorded here with every step it took.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Workflow</th>
                <th>Trigger</th>
                <th>Record</th>
                <th>Status</th>
                <th>Steps</th>
                <th>Duration</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {executions.map((execution) => (
                <tr key={execution.id}>
                  <td className={ui.cellMuted}>
                    {formatDateTime(execution.created_at)}
                  </td>
                  <td>
                    <span className={ui.cellStrong}>
                      {execution.workflow_name}
                    </span>
                    <div className={ui.cellMuted}>
                      v{execution.workflow_version}
                    </div>
                  </td>
                  <td>{triggerLabel(execution.trigger_type)}</td>
                  <td className={ui.cellMuted}>
                    {execution.entity_label ?? "—"}
                  </td>
                  <td>
                    <span className={executionStatusBadge(execution.status)}>
                      {execution.status}
                    </span>
                  </td>
                  <td className={ui.cellMuted}>{stepsSummary(execution)}</td>
                  <td className={ui.cellMuted}>
                    {formatDuration(execution.duration_ms)}
                  </td>
                  <td>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        justifyContent: "flex-end",
                        flexWrap: "wrap",
                      }}
                    >
                      <Link
                        href={detailHref(execution)}
                        className={`${ui.btnGhost} ${ui.btnSmall}`}
                      >
                        Details
                      </Link>
                      {(execution.status === "failed" ||
                        execution.status === "partial") && (
                        <form action={retryFailedExecution}>
                          <input
                            type="hidden"
                            name="execution_id"
                            value={execution.id}
                          />
                          <button
                            type="submit"
                            className={`${ui.btnGhost} ${ui.btnSmall}`}
                          >
                            Retry failed steps
                          </button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail && (
        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>
            {detail.workflow_name} — run detail
          </h2>
          <p className={ui.panelHint}>
            {triggerLabel(detail.trigger_type)} ·{" "}
            {formatDateTime(detail.created_at)} · version{" "}
            {detail.workflow_version}
            {detail.entity_label ? ` · record: ${detail.entity_label}` : ""} ·
            duration {formatDuration(detail.duration_ms)}
          </p>
          <p style={{ margin: "0 0 12px" }}>
            <span className={executionStatusBadge(detail.status)}>
              {detail.status}
            </span>{" "}
            <span className={ui.cellMuted}>{stepsSummary(detail)}</span>
          </p>
          {detail.error && (
            <div className={ui.error} style={{ marginBottom: 14 }}>
              {detail.error}
            </div>
          )}
          {detail.steps.length === 0 ? (
            <p className={ui.panelHint} style={{ margin: 0 }}>
              No steps were recorded for this run.
            </p>
          ) : (
            <div>
              {detail.steps.map((step, index) => (
                <div key={index} className={ui.listRow}>
                  <div>
                    <span className={ui.cellStrong}>
                      {index + 1}. {actionLabel(step.type)}
                    </span>
                    <div className={ui.cellMuted}>{step.detail}</div>
                  </div>
                  <span className={stepStatusBadge(step.status)}>
                    {step.status}
                  </span>
                </div>
              ))}
            </div>
          )}
          {(detail.status === "failed" || detail.status === "partial") && (
            <form action={retryFailedExecution} style={{ marginTop: 16 }}>
              <input type="hidden" name="execution_id" value={detail.id} />
              <button type="submit" className={ui.btnPrimary}>
                Retry failed steps
              </button>
              <p className={ui.panelHint} style={{ marginTop: 8 }}>
                Retrying re-runs only the failed steps, against the record as
                it is now, using the workflow&rsquo;s current definition. It
                writes a new log entry — this one stays as the record of the
                original run.
              </p>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
