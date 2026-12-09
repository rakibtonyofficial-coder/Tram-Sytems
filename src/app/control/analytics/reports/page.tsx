import Link from "next/link";
import { REPORT_SOURCE_LIST } from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  NOT_LIVE_MESSAGE,
  formatDateTime,
  modeSummaryFor,
  rangeLabel,
  reportBuilderPath,
  reportViewPath,
  sourceLabel,
  toReportRow,
  type SavedReportRow,
} from "./lib";
import { createReport, deleteReport, duplicateReport } from "./actions";
import {
  CalendarClock,
  CircleDot,
  FileText,
  Hash,
  ScrollText,
  User,
} from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A report needs a name before it can be created.",
  "bad-source": "That data source is not available.",
  "create-failed":
    "Something went wrong creating that report. Please try again.",
  "duplicate-failed":
    "Something went wrong duplicating that report. Please try again.",
  "delete-failed":
    "Something went wrong deleting that report. Only workspace owners, admins and managers can delete reports.",
  "not-found": "That report no longer exists.",
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const { data, error } = await supabase
    .from("saved_reports")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false })
    .limit(200);

  const reports: SavedReportRow[] = (
    (data ?? []) as Array<Record<string, unknown>>
  )
    .map(toReportRow)
    .filter((row): row is SavedReportRow => row !== null);

  // Creator names, resolved from profiles in one query.
  const creatorNames = new Map<string, string>();
  const creatorIds = [
    ...new Set(reports.map((r) => r.created_by).filter(Boolean)),
  ] as string[];
  if (creatorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", creatorIds);
    for (const profile of (profiles ?? []) as Array<Record<string, unknown>>) {
      if (typeof profile.id === "string" && typeof profile.full_name === "string") {
        creatorNames.set(profile.id, profile.full_name);
      }
    }
  }

  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["create-failed"])
    : null;

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <ScrollText size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Reports</h1>
        </div>
        <div className={ui.headerActions}>
          <a href="#new-report" className={ui.btnPrimary}>
            New report
          </a>
        </div>
      </div>

      <p className={ui.summaryLine}>
        <strong>{reports.length}</strong> saved report
        {reports.length === 1 ? "" : "s"} in {context.workspace.name}. Every
        report runs live against your data — nothing here is a cached
        snapshot.
      </p>

      {error && <div className={ui.notice}>{NOT_LIVE_MESSAGE}</div>}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      {reports.length === 0 && !error ? (
        <div className={ui.emptyPlain}>
          <p className={ui.emptyPlainTitle}>No saved reports yet</p>
          <p className={ui.emptyPlainText}>
            Create one below: pick a data source, then choose columns,
            filters and grouping in the builder.
          </p>
        </div>
      ) : (
        <div className={ui.dbWrap}>
          <table className={ui.dbTable}>
            <colgroup>
              <col style={{ minWidth: 220 }} />
              <col style={{ minWidth: 120 }} />
              <col style={{ minWidth: 120 }} />
              <col style={{ minWidth: 170 }} />
              <col style={{ minWidth: 140 }} />
              <col style={{ minWidth: 130 }} />
              <col style={{ minWidth: 230 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className={ui.dbTh}>
                    <FileText size={13} /> Report
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <Hash size={13} /> Source
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CalendarClock size={13} /> Range
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CircleDot size={13} /> Mode
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CalendarClock size={13} /> Updated
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <User size={13} /> Created by
                  </span>
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr key={report.id}>
                  <td>
                    <Link href={reportViewPath(report.id)}>{report.name}</Link>
                    {report.description && (
                      <div className={ui.cellMuted}>{report.description}</div>
                    )}
                  </td>
                  <td>{sourceLabel(report.source)}</td>
                  <td className={ui.cellMuted}>
                    {rangeLabel(report.definition.range)}
                  </td>
                  <td className={ui.cellMuted}>
                    {modeSummaryFor(report.source, report.definition)}
                  </td>
                  <td className={ui.cellMuted}>
                    {formatDateTime(report.updated_at)}
                  </td>
                  <td className={ui.cellMuted}>
                    {report.created_by
                      ? (creatorNames.get(report.created_by) ?? "—")
                      : "—"}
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
                        href={reportViewPath(report.id)}
                        className={`${ui.btnPrimary} ${ui.btnSmall}`}
                      >
                        Run
                      </Link>
                      <Link
                        href={reportBuilderPath(report.id)}
                        className={ui.btnQuiet}
                      >
                        Edit
                      </Link>
                      <form action={duplicateReport}>
                        <input type="hidden" name="id" value={report.id} />
                        <button type="submit" className={ui.btnQuiet}>
                          Duplicate
                        </button>
                      </form>
                      <form action={deleteReport}>
                        <input type="hidden" name="id" value={report.id} />
                        <button type="submit" className={ui.btnQuietDanger}>
                          Delete
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={7}>
                  <a href="#new-report" className={ui.ghostRow}>
                    + New report
                  </a>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <section
        className={ui.plainSection}
        id="new-report"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={ui.plainSectionTitle}>New report</h2>
        <p className={ui.panelHint}>
          Starts with the first four fields of the source as columns and a
          “This month” range. The source is fixed once the report exists —
          columns, filters, grouping and range are all set in the builder.
        </p>
        <form action={createReport} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Name</span>
              <input
                className={ui.input}
                name="name"
                placeholder="Won deals by stage"
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Data source</span>
              <select className={ui.select} name="source" defaultValue="deals">
                {REPORT_SOURCE_LIST.map((source) => (
                  <option key={source.key} value={source.key}>
                    {source.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create report
            </button>
          </div>
        </form>
      </section>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Data sources</h2>
        <p className={ui.panelHint}>
          What each source can report on. Money is always shown in the
          record&rsquo;s own currency — reports never convert between
          currencies.
        </p>
        {REPORT_SOURCE_LIST.map((source) => (
          <div key={source.key} className={ui.listRow}>
            <div>
              <span className={ui.cellStrong}>{source.label}</span>
              <div className={ui.cellMuted}>
                {source.fields.map((f) => f.label).join(" · ")}
              </div>
            </div>
            <span className={ui.cellMuted} style={{ textAlign: "right" }}>
              {source.fields.length} fields ·{" "}
              {source.fields.filter((f) => f.groupable).length} groupable ·{" "}
              {source.fields.filter((f) => f.summable).length} summable
            </span>
          </div>
        ))}
      </section>
    </main>
  );
}
