import Link from "next/link";
import { notFound } from "next/navigation";
import {
  REPORT_SOURCES,
  formatCellDisplay,
  getField,
  runReport,
  validateDefinition,
} from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  formatDateTime,
  modeSummaryFor,
  rangeLabel,
  reportBuilderPath,
  reportsListPath,
  toReportRow,
} from "../../lib";
import { duplicateReport } from "../../actions";
import ui from "../../../../ui/ui.module.css";

// Authenticated route: runs the report live on every request.
export const instant = false;

// Rows mode renders at most this many rows in the browser; the
// CSV export always carries the full result.
const DISPLAY_ROW_CAP = 500;

function ShareBar({ share }: { share: number }) {
  return (
    <div className={ui.progressTrack} style={{ minWidth: 90 }}>
      <div
        className={ui.progressFill}
        style={{ width: `${Math.min(Math.max(share, 0), 100)}%` }}
      />
    </div>
  );
}

export default async function ReportViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;
  const workspaceId = context.workspace.id;

  const { data } = await supabase
    .from("saved_reports")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  const report = data ? toReportRow(data as Record<string, unknown>) : null;
  if (!report) {
    notFound();
  }

  const sourceDef = REPORT_SOURCES[report.source];
  const definition = report.definition;
  const issues = validateDefinition(report.source, definition);
  const result = await runReport(supabase, workspaceId, report.source, definition);

  const exportHref = `/control/analytics/reports/${report.id}/export`;

  // Grouped-mode value formatting follows the aggregate field.
  const sumField =
    definition.aggregate.fn === "sum" && definition.aggregate.field
      ? getField(report.source, definition.aggregate.field)
      : undefined;
  const formatValue = (value: number): string =>
    sumField ? formatCellDisplay(sumField, value, null) : value.toLocaleString("en-US");

  // Rows-mode columns mirror the engine: the definition's valid
  // columns, or every field when none were chosen.
  const requestedColumns = definition.columns.filter((key) =>
    getField(report.source, key),
  );
  const columnKeys =
    requestedColumns.length > 0
      ? requestedColumns
      : sourceDef.fields.map((f) => f.key);

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>
            Brand You Brain / Analytics /{" "}
            <Link href={reportsListPath()}>Reports</Link>
          </p>
          <h1 className={ui.title}>{report.name}</h1>
          <p className={ui.subtitle}>
            {sourceDef.label} · {rangeLabel(definition.range)} ·{" "}
            {modeSummaryFor(report.source, definition)} · updated{" "}
            {formatDateTime(report.updated_at)}
          </p>
          {report.description && (
            <p className={ui.subtitle}>{report.description}</p>
          )}
        </div>
        <div className={ui.headerActions}>
          <Link href={reportBuilderPath(report.id)} className={ui.btnGhost}>
            Edit
          </Link>
          <a href={exportHref} className={ui.btnGhost}>
            Export CSV
          </a>
          <form action={duplicateReport}>
            <input type="hidden" name="id" value={report.id} />
            <button type="submit" className={ui.btnGhost}>
              Duplicate
            </button>
          </form>
        </div>
      </header>

      {query.saved === "1" && (
        <div className={ui.notice}>
          Saved — this run uses the new definition.
        </div>
      )}
      {issues.length > 0 && (
        <div className={ui.error}>
          <strong>This report has definition problems:</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {issues.map((issue, index) => (
              <li key={index} style={{ marginBottom: 4 }}>
                {issue}
              </li>
            ))}
          </ul>
          <p style={{ margin: "8px 0 0" }}>
            Invalid parts are ignored when the report runs.{" "}
            <Link href={reportBuilderPath(report.id)}>Open the builder</Link>{" "}
            to fix them.
          </p>
        </div>
      )}
      {result.sourceUnavailable && (
        <div className={ui.notice}>{result.sourceUnavailable}</div>
      )}
      {result.truncated && (
        <div className={ui.notice}>
          More than 2,000 records matched — this report is based on the
          first 2,000. Narrow the range or add filters for exact figures.
        </div>
      )}

      {result.mode === "grouped" ? (
        <>
          <div className={ui.stats}>
            <div className={ui.stat}>
              <p className={ui.statLabel}>
                {sumField ? `Total · sum of ${sumField.label}` : "Total records"}
              </p>
              <p className={ui.statValue}>{formatValue(result.total)}</p>
              <p className={ui.statHint}>
                Across {result.groups.length} group
                {result.groups.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          {result.groups.length === 0 ? (
            <div className={ui.empty}>
              <p className={ui.emptyTitle}>No data matches this report</p>
              <p className={ui.emptyText}>
                Try a wider range or fewer filters.
              </p>
            </div>
          ) : (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th>
                      {definition.groupBy
                        ? (getField(report.source, definition.groupBy)?.label ??
                          "Group")
                        : "Group"}
                    </th>
                    <th>{sumField ? `Sum of ${sumField.label}` : "Count"}</th>
                    <th>Records</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {result.groups.map((group) => (
                    <tr key={group.key || "__empty"}>
                      <td className={ui.cellStrong}>{group.label}</td>
                      <td>{formatValue(group.value)}</td>
                      <td className={ui.cellMuted}>
                        {group.count.toLocaleString("en-US")}
                      </td>
                      <td>
                        <ShareBar
                          share={
                            result.total > 0
                              ? (group.value / result.total) * 100
                              : 0
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={ui.stats}>
            <div className={ui.stat}>
              <p className={ui.statLabel}>Matching records</p>
              <p className={ui.statValue}>
                {result.total.toLocaleString("en-US")}
              </p>
              <p className={ui.statHint}>
                {sourceDef.label} in {rangeLabel(definition.range)}
              </p>
            </div>
          </div>
          {result.rows.length === 0 ? (
            <div className={ui.empty}>
              <p className={ui.emptyTitle}>No data matches this report</p>
              <p className={ui.emptyText}>
                Try a wider range or fewer filters.
              </p>
            </div>
          ) : (
            <>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <thead>
                    <tr>
                      {columnKeys.map((key) => (
                        <th key={key}>
                          {getField(report.source, key)?.label ?? key}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.slice(0, DISPLAY_ROW_CAP).map((row) => (
                      <tr key={row.id}>
                        {columnKeys.map((key) => (
                          <td key={key}>{row.cells[key]?.display ?? "—"}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.rows.length > DISPLAY_ROW_CAP && (
                <p className={ui.panelHint} style={{ marginTop: 10 }}>
                  Showing the first {DISPLAY_ROW_CAP} of{" "}
                  {result.rows.length.toLocaleString("en-US")} rows — the
                  CSV export carries the full result.
                </p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
