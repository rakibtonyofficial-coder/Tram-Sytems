import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_LIVE_MESSAGE,
  reportViewPath,
} from "../reports/lib";
import {
  createSchedule,
  deleteSchedule,
  toggleSchedule,
} from "./actions";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-report": "Pick a saved report to schedule first.",
  "no-recipients": "Add at least one recipient email address.",
  "invalid-recipients":
    "One of those recipient addresses does not look like an email address. Check the list and try again.",
  "create-failed":
    "Something went wrong saving that schedule. Please try again.",
  "toggle-failed": "Something went wrong changing that schedule.",
  "delete-failed":
    "Something went wrong deleting that schedule. Only workspace owners, admins and managers can delete schedules.",
  "not-found": "That schedule no longer exists.",
};

const FREQUENCY_LABELS: Record<string, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

type ScheduleRow = {
  id: string;
  report_id: string;
  recipients: string[];
  frequency: string;
  enabled: boolean;
  last_sent_at: string | null;
};

function toScheduleRow(row: Record<string, unknown>): ScheduleRow {
  return {
    id: String(row.id),
    report_id: typeof row.report_id === "string" ? row.report_id : "",
    recipients: Array.isArray(row.recipients)
      ? row.recipients.filter(
          (entry): entry is string => typeof entry === "string",
        )
      : [],
    frequency: typeof row.frequency === "string" ? row.frequency : "weekly",
    enabled: row.enabled !== false,
    last_sent_at:
      typeof row.last_sent_at === "string" ? row.last_sent_at : null,
  };
}

export default async function ScheduledReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const reportsResult = await supabase
    .from("saved_reports")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true })
    .limit(200);

  const schedulesResult = await supabase
    .from("report_schedules")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);

  const notLive = Boolean(reportsResult.error || schedulesResult.error);

  const reports = (
    (reportsResult.data ?? []) as Array<Record<string, unknown>>
  ).map((row) => ({
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "Untitled report",
  }));
  const reportNames = new Map(reports.map((r) => [r.id, r.name]));

  const schedules: ScheduleRow[] = (
    (schedulesResult.data ?? []) as Array<Record<string, unknown>>
  ).map(toScheduleRow);

  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["create-failed"])
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Analytics / Scheduled</p>
          <h1 className={ui.title}>
            Scheduled reports, <em>ready when email is.</em>
          </h1>
          <p className={ui.subtitle}>
            {schedules.length} schedule{schedules.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name} — all of them waiting for delivery to
            be connected.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/analytics/reports" className={ui.btnGhost}>
            Custom reports
          </Link>
          <Link href="/control/analytics" className={ui.btnGhost}>
            Analytics overview
          </Link>
        </div>
      </header>

      {notLive && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}
      {params.created === "1" && (
        <div className={ui.notice}>
          Schedule saved. It will start delivering as soon as an email
          provider is connected — nothing is sent until then.
        </div>
      )}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Delivery is not connected yet</h2>
        <p className={ui.panelHint} style={{ margin: 0 }}>
          Scheduled delivery needs two things Brand You Brain does not have
          yet: a connected email provider to send the reports, and a
          background scheduler to send them on time. Neither is connected,
          so you can prepare schedules now — report, recipients, frequency —
          and they will start delivering as soon as email is connected.
          Nothing has ever been sent from this page, and no schedule below
          has delivered a report.
        </p>
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>New schedule</h2>
        <p className={ui.panelHint}>
          The schedule is stored exactly as you set it. When delivery is
          connected, enabled schedules will send the report&rsquo;s latest
          results to the recipients on the chosen frequency.
        </p>
        <form action={createSchedule} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Report</span>
              <select
                className={ui.select}
                name="report_id"
                defaultValue={reports[0]?.id ?? ""}
                disabled={reports.length === 0}
              >
                {reports.length === 0 ? (
                  <option value="">No saved reports yet</option>
                ) : (
                  reports.map((report) => (
                    <option key={report.id} value={report.id}>
                      {report.name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Frequency</span>
              <select className={ui.select} name="frequency" defaultValue="weekly">
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
          </div>
          <label className={ui.field}>
            <span className={ui.label}>Recipients</span>
            <input
              className={ui.input}
              name="recipients"
              placeholder="you@company.com, team@company.com"
            />
          </label>
          <p className={ui.panelHint} style={{ margin: 0 }}>
            Comma-separated email addresses.
          </p>
          <label
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              fontSize: 13,
            }}
          >
            <input
              type="checkbox"
              className={ui.checkbox}
              name="enabled"
              defaultChecked
            />
            Enabled — start delivering as soon as email is connected
          </label>
          <div>
            <button
              type="submit"
              className={ui.btnPrimary}
              disabled={reports.length === 0}
            >
              Save schedule
            </button>
            {reports.length === 0 && (
              <p className={ui.panelHint} style={{ marginTop: 8 }}>
                Create a report first — schedules send saved reports.
              </p>
            )}
          </div>
        </form>
      </section>

      {schedules.length === 0 && !notLive ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No schedules yet</p>
          <p className={ui.emptyText}>
            Prepare one above and it will be ready the moment email
            delivery is connected.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Report</th>
                <th>Recipients</th>
                <th>Frequency</th>
                <th>Status</th>
                <th>Last sent</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {schedules.map((schedule) => (
                <tr key={schedule.id}>
                  <td>
                    <Link href={reportViewPath(schedule.report_id)}>
                      {reportNames.get(schedule.report_id) ?? "Deleted report"}
                    </Link>
                  </td>
                  <td className={ui.cellMuted}>
                    {schedule.recipients.length > 0
                      ? schedule.recipients.join(", ")
                      : "—"}
                  </td>
                  <td className={ui.cellMuted}>
                    {FREQUENCY_LABELS[schedule.frequency] ?? schedule.frequency}
                  </td>
                  <td>
                    <span className={ui.badgeAmber}>
                      Waiting for email provider
                    </span>
                    <div className={ui.cellMuted}>
                      {schedule.enabled ? "Enabled" : "Disabled"}
                    </div>
                  </td>
                  <td className={ui.cellMuted}>
                    {schedule.last_sent_at ?? "Never"}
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
                      <form action={toggleSchedule}>
                        <input type="hidden" name="id" value={schedule.id} />
                        <button
                          type="submit"
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                        >
                          {schedule.enabled ? "Disable" : "Enable"}
                        </button>
                      </form>
                      <form action={deleteSchedule}>
                        <input type="hidden" name="id" value={schedule.id} />
                        <button
                          type="submit"
                          className={`${ui.btnDanger} ${ui.btnSmall}`}
                        >
                          Delete
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Delivery history</h2>
        <p className={ui.panelHint} style={{ margin: 0 }}>
          No deliveries yet — nothing has ever been sent. Once an email
          provider is connected and schedules start running, every delivery
          will be listed here with its time, report and recipients.
        </p>
      </section>
    </main>
  );
}
