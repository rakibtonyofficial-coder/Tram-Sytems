import {
  RANGE_PRESETS,
  REPORT_SOURCES,
  getField,
  isReportSource,
  normalizeDefinition,
  type ReportDefinition,
  type ReportSource,
} from "@/lib/control/reports-engine";

// Shared helpers for the custom reports UI (spec Page 10.2).
// Server-side only: the reports engine pulls in next/headers,
// so client components receive catalog data as props instead
// of importing the engine themselves.

export const NOT_LIVE_MESSAGE =
  "The analytics tables are not live on Supabase yet. Run the analytics " +
  "migration (20261207006000_analytics.sql) in the Supabase SQL editor — " +
  "until then, saved reports and report schedules cannot be stored.";

export type SavedReportRow = {
  id: string;
  name: string;
  description: string;
  source: ReportSource;
  definition: ReportDefinition;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
};

/** Parse a saved_reports row; returns null for an unknown source. */
export function toReportRow(
  row: Record<string, unknown>,
): SavedReportRow | null {
  if (!isReportSource(row.source)) return null;
  return {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "Untitled report",
    description: typeof row.description === "string" ? row.description : "",
    source: row.source,
    definition: normalizeDefinition(row.definition),
    created_by: typeof row.created_by === "string" ? row.created_by : null,
    created_at: typeof row.created_at === "string" ? row.created_at : null,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

export function reportsListPath(): string {
  return "/control/analytics/reports";
}

export function reportBuilderPath(id: string): string {
  return `/control/analytics/reports/${id}`;
}

export function reportViewPath(id: string): string {
  return `/control/analytics/reports/${id}/view`;
}

export function sourceLabel(source: string): string {
  return isReportSource(source) ? REPORT_SOURCES[source].label : source;
}

export function rangeLabel(range: string): string {
  return RANGE_PRESETS.find((preset) => preset.value === range)?.label ?? range;
}

/** One-line summary of how a report presents its data. */
export function modeSummaryFor(
  source: ReportSource,
  definition: ReportDefinition,
): string {
  if (!definition.groupBy) return "Rows";
  const groupField = getField(source, definition.groupBy);
  const groupLabel = groupField?.label ?? definition.groupBy;
  if (definition.aggregate.fn === "sum" && definition.aggregate.field) {
    const sumField = getField(source, definition.aggregate.field);
    return `Grouped by ${groupLabel} · Sum of ${sumField?.label ?? definition.aggregate.field}`;
  }
  return `Grouped by ${groupLabel} · Count`;
}

/** The definition a brand-new report starts with. */
export function defaultDefinition(source: ReportSource): ReportDefinition {
  return {
    columns: REPORT_SOURCES[source].fields.slice(0, 4).map((f) => f.key),
    filters: [],
    groupBy: null,
    aggregate: { fn: "count", field: null },
    range: "this_month",
  };
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const OPERATOR_LABELS: Record<string, string> = {
  eq: "is",
  neq: "is not",
  contains: "contains",
  gte: "is at least",
  lte: "is at most",
};

export function operatorLabel(operator: string): string {
  return OPERATOR_LABELS[operator] ?? operator;
}
