import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_LIVE_MESSAGE,
  executionStatusBadge,
  formatDateTime,
  toExecutionRow,
  triggerLabel,
  type ExecutionRow,
} from "./lib";
import { runSweep } from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

export default async function AutomationOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    swept?: string;
    overdue?: string;
    deadlines?: string;
    scheduled?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const { data: workflowRows, error: workflowsError } = await supabase
    .from("automation_workflows")
    .select("id, status")
    .eq("workspace_id", workspaceId)
    .limit(1000);

  const workflows = (workflowRows ?? []) as Array<{ status: string }>;
  const totalWorkflows = workflows.length;
  const activeCount = workflows.filter((w) => w.status === "active").length;
  const pausedCount = workflows.filter((w) => w.status === "paused").length;

  const [{ count: executionsTotal }, { count: executionsFailed }, { data: recentRows }] =
    await Promise.all([
      supabase
        .from("automation_executions")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("automation_executions")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("status", "failed"),
      supabase
        .from("automation_executions")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

  const recent: ExecutionRow[] = (
    (recentRows ?? []) as Array<Record<string, unknown>>
  ).map(toExecutionRow);

  const swept = params.swept === "1";

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Automation</p>
          <h1 className={ui.title}>
            Automation, <em>working while you don&rsquo;t.</em>
          </h1>
          <p className={ui.subtitle}>
            Rule-based workflows for {context.workspace.name} — no AI, just
            your rules, executed by the app itself.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/automation/workflows" className={ui.btnGhost}>
            Workflows
          </Link>
          <Link href="/control/automation/templates" className={ui.btnGhost}>
            Templates
          </Link>
          <Link href="/control/automation/logs" className={ui.btnGhost}>
            Execution logs
          </Link>
        </div>
      </header>

      {workflowsError && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}

      {swept && (
        <div className={ui.notice}>
          Scheduled checks complete: {params.overdue ?? "0"} overdue invoice
          {params.overdue === "1" ? "" : "s"} checked, {params.deadlines ?? "0"}{" "}
          task deadline{params.deadlines === "1" ? "" : "s"} checked,{" "}
          {params.scheduled ?? "0"} scheduled workflow
          {params.scheduled === "1" ? "" : "s"} run. Anything the checks
          triggered is in the{" "}
          <Link href="/control/automation/logs">execution logs</Link>.
        </div>
      )}

      <div className={ui.stats}>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Total workflows</p>
          <p className={ui.statValue}>{totalWorkflows}</p>
          <p className={ui.statHint}>Drafts included</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Active</p>
          <p className={ui.statValue}>{activeCount}</p>
          <p className={ui.statHint}>Running on real events</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Paused</p>
          <p className={ui.statValue}>{pausedCount}</p>
          <p className={ui.statHint}>Not executing</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Executions</p>
          <p className={ui.statValue}>{executionsTotal ?? 0}</p>
          <p className={ui.statHint}>All time, tests included</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Failed executions</p>
          <p className={ui.statValue}>{executionsFailed ?? 0}</p>
          <p className={ui.statHint}>
            Fully failed runs — partial runs are in the logs
          </p>
        </div>
      </div>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>How automation runs here</h2>
        <p className={ui.panelHint}>
          Most workflows fire from real actions inside Brand You Brain: creating
          a contact, moving a deal, completing a task, recording a payment and
          the other events listed in the builder run their active workflows
          immediately, and every run is written to the execution logs.
        </p>
        <p className={ui.panelHint}>
          Three kinds of checks are time-based — invoices going overdue, task
          deadlines approaching, and workflows set to run on a daily or weekly
          schedule. Brand You Brain has no background worker connected yet, so
          those run when a team member clicks the button below (the sweep).
          Nothing is silently skipped: if the sweep has not run, those
          workflows simply have not fired yet, and the logs show exactly what
          ran and when.
        </p>
        <form action={runSweep}>
          <button type="submit" className={ui.btnPrimary}>
            Run scheduled checks
          </button>
        </form>
      </section>

      <section>
        <h2 className={ui.panelTitle} style={{ marginBottom: 12 }}>
          Recent activity
        </h2>
        {recent.length === 0 ? (
          <div className={ui.empty}>
            <p className={ui.emptyTitle}>No executions yet</p>
            <p className={ui.emptyText}>
              Activate a workflow and do the thing that triggers it — or run a
              test from the builder — and the run will appear here.
            </p>
            <Link href="/control/automation/workflows" className={ui.btnPrimary}>
              Go to workflows
            </Link>
          </div>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Workflow</th>
                  <th>Trigger</th>
                  <th>Record</th>
                  <th>Status</th>
                  <th>When</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {recent.map((execution) => (
                  <tr key={execution.id}>
                    <td className={ui.cellStrong}>{execution.workflow_name}</td>
                    <td>{triggerLabel(execution.trigger_type)}</td>
                    <td className={ui.cellMuted}>
                      {execution.entity_label ?? "—"}
                    </td>
                    <td>
                      <span className={executionStatusBadge(execution.status)}>
                        {execution.status}
                      </span>
                    </td>
                    <td className={ui.cellMuted}>
                      {formatDateTime(execution.created_at)}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Link
                        href={`/control/automation/logs?execution=${execution.id}`}
                        className={`${ui.btnGhost} ${ui.btnSmall}`}
                      >
                        View log
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
