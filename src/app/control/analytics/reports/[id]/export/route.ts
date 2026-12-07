import {
  getField,
  isReportSource,
  normalizeDefinition,
  runReport,
  type ReportSource,
} from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { toCsvRow } from "../../../../crm/contacts/csv";

export const preferredRegion = "icn1"; // Run beside the Supabase DB (Seoul, ap-northeast-2) — set 2026-12-08

// Authenticated route: runs the saved report and downloads the
// result as CSV. Grouped reports export group/value/count;
// rows reports export the definition's columns with raw values
// (money_cents fields are raw cents, exactly as stored).

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "report";
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data } = await supabase
    .from("saved_reports")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!data || !isReportSource(data.source)) {
    return new Response("Report not found", { status: 404 });
  }

  const source = data.source as ReportSource;
  const definition = normalizeDefinition(data.definition);
  const result = await runReport(supabase, context.workspace.id, source, definition);

  const lines: string[] = [];

  if (result.mode === "grouped") {
    const groupLabel = definition.groupBy
      ? (getField(source, definition.groupBy)?.label ?? "Group")
      : "Group";
    lines.push(toCsvRow([groupLabel, "Value", "Rows"]));
    for (const group of result.groups) {
      lines.push(toCsvRow([group.label, group.value, group.count]));
    }
  } else {
    const requestedColumns = definition.columns.filter((key) =>
      getField(source, key),
    );
    const columnKeys =
      requestedColumns.length > 0
        ? requestedColumns
        : Object.keys(result.rows[0]?.cells ?? {});
    lines.push(
      toCsvRow(columnKeys.map((key) => getField(source, key)?.label ?? key)),
    );
    for (const row of result.rows) {
      lines.push(
        toCsvRow(
          columnKeys.map((key) => {
            const raw = row.cells[key]?.raw ?? null;
            return typeof raw === "boolean" ? String(raw) : raw;
          }),
        ),
      );
    }
  }

  const name = typeof data.name === "string" ? data.name : "report";
  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugify(name)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
