import Link from "next/link";
import { notFound } from "next/navigation";
import { RANGE_PRESETS, REPORT_SOURCES } from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  formatDateTime,
  reportViewPath,
  reportsListPath,
  toReportRow,
} from "../lib";
import ReportBuilder from "./builder";
import { ScrollText } from "lucide-react";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A report needs a name before it can be saved.",
  "save-failed": "Something went wrong saving that report. Please try again.",
};

export default async function ReportBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; issues?: string }>;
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
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <ScrollText size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>{report.name}</h1>
        </div>
        <div className={ui.headerActions}>
          <Link href={reportViewPath(report.id)} className={ui.btnPrimary}>
            Run report
          </Link>
          <Link href={reportsListPath()} className={ui.btnGhost}>
            All reports
          </Link>
        </div>
      </div>

      <p className={ui.summaryLine}>
        Report builder · Source <strong>{sourceDef.label}</strong> · last
        updated {formatDateTime(report.updated_at)}
      </p>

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

      <ReportBuilder
        reportId={report.id}
        source={report.source}
        fields={sourceDef.fields}
        dateField={sourceDef.dateField}
        rangePresets={RANGE_PRESETS}
        initialName={report.name}
        initialDescription={report.description}
        initialDefinition={report.definition}
      />
    </main>
  );
}
