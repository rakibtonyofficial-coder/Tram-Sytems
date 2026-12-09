import { createClient } from "@/lib/supabase/server";
import {
  computeInvoiceTotals,
  effectiveInvoiceStatus,
  formatMoney,
} from "@/lib/control/invoicing";
import type { InvoiceStatus } from "@/types/control/invoicing";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

type Row = Record<string, unknown>;

// =========================================================
// CUSTOM REPORT ENGINE (spec Page 10.2)
//
// A saved report is a source + a definition (see the
// saved_reports migration). This module is the single place
// that knows how a source's virtual fields map to real
// columns and joins, how filters compare, and how results
// are formatted. The Reports UI never queries tables
// directly.
//
// Money units (IMPORTANT for the UI):
// - Fields of kind "money_cents" hold integer cents as their
//   raw value. Filter values for them must arrive in CENTS.
// - Fields of kind "money_major" (deals.value, projects
//   .budget — NUMERIC columns) hold major units (e.g. 1200.50
//   taka). Filter values for them must arrive in MAJOR units.
// Grouped sums never convert currencies: when rows in a sum
// span several currencies the amounts are added as stored,
// exactly like the rest of the app — group by "currency" if
// a per-currency split is needed.
// =========================================================

export type ReportSource =
  | "contacts"
  | "deals"
  | "invoices"
  | "payments"
  | "expenses"
  | "tasks"
  | "projects";

export type FieldKind =
  | "text"
  | "number"
  | "money_cents"
  | "money_major"
  | "date"
  | "datetime"
  | "status"
  | "member"
  | "company"
  | "contact"
  | "project"
  | "boolean";

export type FilterOperator = "eq" | "neq" | "contains" | "gte" | "lte";

export type FieldDef = {
  /** Virtual key used in definitions; mapped to real columns/joins here. */
  key: string;
  label: string;
  kind: FieldKind;
  filterable: boolean;
  operators: FilterOperator[];
  groupable: boolean;
  summable: boolean;
};

export type ReportSourceDef = {
  key: ReportSource;
  label: string;
  table: string;
  /** Column the range preset filters on. */
  dateField: string;
  fields: FieldDef[];
};

const TEXT_OPS: FilterOperator[] = ["eq", "neq", "contains"];
const EQ_OPS: FilterOperator[] = ["eq", "neq"];
const NUM_OPS: FilterOperator[] = ["eq", "gte", "lte"];
const DATE_OPS: FilterOperator[] = ["eq", "gte", "lte"];

function field(
  key: string,
  label: string,
  kind: FieldKind,
  options: Partial<Pick<FieldDef, "filterable" | "operators" | "groupable" | "summable">> = {},
): FieldDef {
  const defaults: Pick<FieldDef, "filterable" | "operators" | "groupable" | "summable"> =
    kind === "number" || kind === "money_cents" || kind === "money_major"
      ? { filterable: true, operators: NUM_OPS, groupable: false, summable: true }
      : kind === "date" || kind === "datetime"
        ? { filterable: true, operators: DATE_OPS, groupable: false, summable: false }
        : kind === "text"
          ? { filterable: true, operators: TEXT_OPS, groupable: false, summable: false }
          : // status / member / company / contact / project / boolean
            { filterable: true, operators: EQ_OPS, groupable: true, summable: false };
  return { key, label, kind, ...defaults, ...options };
}

export const REPORT_SOURCES: Record<ReportSource, ReportSourceDef> = {
  contacts: {
    key: "contacts",
    label: "Contacts",
    table: "contacts",
    dateField: "created_at",
    fields: [
      field("name", "Name", "text", { operators: ["eq", "contains"] }),
      field("email", "Email", "text", { operators: ["eq", "contains"] }),
      field("lifecycle_stage", "Lifecycle stage", "status"),
      field("lead_status", "Lead status", "status"),
      field("lead_score", "Lead score", "number"),
      field("source", "Source", "text", { groupable: true }),
      field("company", "Company", "company"),
      field("owner", "Owner", "member"),
      field("created_at", "Created", "datetime"),
    ],
  },
  deals: {
    key: "deals",
    label: "Deals",
    table: "deals",
    dateField: "created_at",
    fields: [
      field("title", "Title", "text", { operators: ["eq", "contains"] }),
      // deals.value is NUMERIC major units; the stage-name rule below
      // (stage literally named "Won"/"Lost") is the same one the
      // pipeline board and automation engine use for status.
      field("value", "Value", "money_major"),
      field("currency", "Currency", "status"),
      field("stage", "Stage", "text", { operators: EQ_OPS, groupable: true }),
      field("status", "Status", "status"),
      field("priority", "Priority", "status"),
      field("source", "Source", "text", { groupable: true }),
      field("company", "Company", "company"),
      field("contact", "Contact", "contact"),
      field("owner", "Owner", "member"),
      field("expected_close_date", "Expected close", "date"),
      field("created_at", "Created", "datetime"),
    ],
  },
  invoices: {
    key: "invoices",
    label: "Invoices",
    table: "invoices",
    dateField: "issue_date",
    fields: [
      field("number", "Number", "text", { operators: ["eq", "contains"] }),
      // Status is also resolved after the fetch: the effective
      // status derived from the money (effectiveInvoiceStatus).
      field("status", "Status", "status"),
      // total / paid / balance are VIRTUAL: total comes from
      // invoice_items via computeInvoiceTotals, paid is the sum of
      // the invoice's payments. Both are integer cents and are
      // resolved (and filtered) after the fetch.
      field("total", "Total", "money_cents"),
      field("paid", "Paid", "money_cents"),
      field("balance", "Balance", "money_cents"),
      field("currency", "Currency", "status"),
      field("company", "Company", "company"),
      field("contact", "Contact", "contact"),
      field("project", "Project", "project"),
      field("issue_date", "Issue date", "date"),
      field("due_date", "Due date", "date"),
    ],
  },
  payments: {
    key: "payments",
    label: "Payments",
    table: "payments",
    dateField: "paid_at",
    fields: [
      field("amount", "Amount", "money_cents"),
      field("method", "Method", "text", { operators: EQ_OPS, groupable: true }),
      field("reference", "Reference", "text", { operators: ["eq", "contains"] }),
      field("invoice", "Invoice", "text", { operators: ["eq", "contains"], groupable: true }),
      field("currency", "Currency", "status"),
      field("paid_at", "Paid at", "datetime"),
    ],
  },
  expenses: {
    key: "expenses",
    label: "Expenses",
    table: "expenses",
    dateField: "expense_date",
    fields: [
      field("title", "Title", "text", { operators: ["eq", "contains"] }),
      field("category", "Category", "text", { operators: EQ_OPS, groupable: true }),
      field("amount", "Amount", "money_cents"),
      field("vendor", "Vendor", "text", { groupable: true }),
      field("payment_method", "Payment method", "status"),
      field("currency", "Currency", "status"),
      field("project", "Project", "project"),
      field("expense_date", "Date", "date"),
    ],
  },
  tasks: {
    key: "tasks",
    label: "Tasks",
    table: "tasks",
    dateField: "created_at",
    fields: [
      field("title", "Title", "text", { operators: ["eq", "contains"] }),
      field("status", "Status", "status"),
      field("priority", "Priority", "status"),
      field("project", "Project", "project"),
      field("assignee", "Assignee", "member"),
      field("due_date", "Due date", "date"),
      field("estimate_minutes", "Estimate (minutes)", "number"),
      field("created_at", "Created", "datetime"),
    ],
  },
  projects: {
    key: "projects",
    label: "Projects",
    table: "projects",
    dateField: "created_at",
    fields: [
      field("name", "Name", "text", { operators: ["eq", "contains"] }),
      field("status", "Status", "status"),
      field("priority", "Priority", "status"),
      // projects.budget is NUMERIC major units with its own
      // projects.currency column.
      field("budget", "Budget", "money_major"),
      field("currency", "Currency", "status"),
      field("company", "Company", "company"),
      field("manager", "Manager", "member"),
      field("start_date", "Start date", "date"),
      field("due_date", "Due date", "date"),
      field("created_at", "Created", "datetime"),
    ],
  },
};

export const REPORT_SOURCE_LIST: ReportSourceDef[] = Object.values(REPORT_SOURCES);

export function isReportSource(value: unknown): value is ReportSource {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(REPORT_SOURCES, value)
  );
}

export function getField(
  source: ReportSource,
  fieldKey: string,
): FieldDef | undefined {
  return REPORT_SOURCES[source].fields.find((f) => f.key === fieldKey);
}

// ---------------------------------------------------------
// Definition (mirrors the saved_reports.definition jsonb)
// ---------------------------------------------------------

export type ReportRangePreset =
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_year"
  | "last_12_months"
  | "all";

export type ReportFilter = {
  field: string;
  operator: FilterOperator;
  /**
   * Filter value. For money_cents fields this must be integer
   * CENTS; for money_major fields, MAJOR units; for number
   * fields, a plain number; otherwise a string compared
   * case-insensitively (relation fields compare against the
   * resolved display name, e.g. the company or member name).
   */
  value: string | number;
};

export type ReportAggregate = {
  fn: "count" | "sum";
  /** Required when fn is "sum"; must name a summable field. */
  field: string | null;
};

export type ReportDefinition = {
  columns: string[];
  filters: ReportFilter[];
  groupBy: string | null;
  aggregate: ReportAggregate;
  range: ReportRangePreset;
};

export const RANGE_PRESETS: { value: ReportRangePreset; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
  { value: "last_12_months", label: "Last 12 months" },
  { value: "all", label: "All time" },
];

export function isRangePreset(value: unknown): value is ReportRangePreset {
  return RANGE_PRESETS.some((preset) => preset.value === value);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/**
 * Resolve a range preset into [start, end) bounds as ISO date
 * strings (YYYY-MM-DD), following the same month arithmetic as
 * the finance reports. Both bounds are null for "all". The end
 * bound is EXCLUSIVE. Bounds work for DATE and TIMESTAMPTZ
 * columns alike (a date string compares as midnight UTC).
 */
export function resolveRange(
  preset: ReportRangePreset,
  now = new Date(),
): { start: string | null; end: string | null } {
  if (preset === "all") return { start: null, end: null };

  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  let startYear = year;
  let startMonth = month;
  let monthCount = 1;

  if (preset === "last_month") {
    const prev = addMonths(year, month, -1);
    startYear = prev.year;
    startMonth = prev.month;
  } else if (preset === "this_quarter") {
    startMonth = Math.floor((month - 1) / 3) * 3 + 1;
    monthCount = 3;
  } else if (preset === "this_year") {
    startMonth = 1;
    monthCount = 12;
  } else if (preset === "last_12_months") {
    const first = addMonths(year, month, -11);
    startYear = first.year;
    startMonth = first.month;
    monthCount = 12;
  }

  const endPoint = addMonths(startYear, startMonth, monthCount);
  return {
    start: dateKey(startYear, startMonth, 1),
    end: dateKey(endPoint.year, endPoint.month, 1),
  };
}

// ---------------------------------------------------------
// Validation
// ---------------------------------------------------------

const FILTER_OPERATORS: FilterOperator[] = ["eq", "neq", "contains", "gte", "lte"];

/**
 * Validate a (possibly raw, untrusted) definition against a
 * source. Returns a list of human-readable issues; an empty
 * list means the definition is runnable. Never throws.
 */
export function validateDefinition(
  source: unknown,
  definition: unknown,
): string[] {
  const issues: string[] = [];

  if (!isReportSource(source)) {
    issues.push(`Unknown report source: ${String(source ?? "")}.`);
    return issues;
  }
  const sourceDef = REPORT_SOURCES[source];

  if (!definition || typeof definition !== "object") {
    issues.push("Report definition is missing or not an object.");
    return issues;
  }
  const def = definition as Partial<ReportDefinition>;

  if (def.range !== undefined && !isRangePreset(def.range)) {
    issues.push(`Unknown range preset: ${String(def.range)}.`);
  }

  if (def.columns !== undefined) {
    if (!Array.isArray(def.columns)) {
      issues.push("Columns must be a list of field keys.");
    } else {
      for (const column of def.columns) {
        if (!getField(source, String(column))) {
          issues.push(`Unknown column "${String(column)}" for ${sourceDef.label}.`);
        }
      }
    }
  }

  if (def.filters !== undefined) {
    if (!Array.isArray(def.filters)) {
      issues.push("Filters must be a list.");
    } else {
      def.filters.forEach((filter, index) => {
        const label = `Filter ${index + 1}`;
        if (!filter || typeof filter !== "object") {
          issues.push(`${label} is not an object.`);
          return;
        }
        const fieldDef = getField(source, String(filter.field ?? ""));
        if (!fieldDef) {
          issues.push(`${label} uses unknown field "${String(filter.field ?? "")}".`);
          return;
        }
        if (!fieldDef.filterable) {
          issues.push(`${label}: "${fieldDef.label}" cannot be filtered on.`);
        }
        if (!FILTER_OPERATORS.includes(filter.operator)) {
          issues.push(`${label} uses unknown operator "${String(filter.operator)}".`);
        } else if (!fieldDef.operators.includes(filter.operator)) {
          issues.push(
            `${label}: operator "${filter.operator}" is not allowed for "${fieldDef.label}".`,
          );
        }
      });
    }
  }

  if (def.groupBy !== undefined && def.groupBy !== null) {
    const groupField = getField(source, String(def.groupBy));
    if (!groupField) {
      issues.push(`Group-by field "${String(def.groupBy)}" does not exist on ${sourceDef.label}.`);
    } else if (!groupField.groupable) {
      issues.push(`"${groupField.label}" cannot be used to group rows.`);
    }
  }

  if (def.aggregate !== undefined) {
    const aggregate = def.aggregate;
    if (!aggregate || typeof aggregate !== "object") {
      issues.push("Aggregate must be an object.");
    } else if (aggregate.fn !== "count" && aggregate.fn !== "sum") {
      issues.push(`Unknown aggregate function: ${String(aggregate.fn)}.`);
    } else if (aggregate.fn === "sum") {
      if (!aggregate.field) {
        issues.push("A sum aggregate needs a field to sum.");
      } else {
        const sumField = getField(source, String(aggregate.field));
        if (!sumField) {
          issues.push(`Sum field "${String(aggregate.field)}" does not exist on ${sourceDef.label}.`);
        } else if (!sumField.summable) {
          issues.push(`"${sumField.label}" cannot be summed.`);
        }
      }
    }
  }

  return issues;
}

/** Normalize a raw definition into a complete, safe one. */
export function normalizeDefinition(raw: unknown): ReportDefinition {
  const def = (raw && typeof raw === "object" ? raw : {}) as Partial<ReportDefinition>;
  return {
    columns: Array.isArray(def.columns) ? def.columns.map(String) : [],
    filters: Array.isArray(def.filters)
      ? def.filters
          .filter((f): f is ReportFilter => !!f && typeof f === "object")
          .map((f) => ({
            field: String(f.field ?? ""),
            operator: f.operator,
            value: f.value ?? "",
          }))
      : [],
    groupBy: def.groupBy ? String(def.groupBy) : null,
    aggregate: {
      fn: def.aggregate?.fn === "sum" ? "sum" : "count",
      field: def.aggregate?.field ? String(def.aggregate.field) : null,
    },
    range: isRangePreset(def.range) ? def.range : "all",
  };
}

// ---------------------------------------------------------
// Result types
// ---------------------------------------------------------

export type ReportCell = {
  raw: string | number | boolean | null;
  display: string;
};

export type ReportRow = {
  id: string;
  cells: Record<string, ReportCell>;
};

export type ReportGroup = {
  /** String form of the grouped raw value ("" when the value is null). */
  key: string;
  label: string;
  /** Aggregate result: row count, or the sum of the aggregate field. */
  value: number;
  /** Rows in this group (same as value when aggregating by count). */
  count: number;
};

export type ReportResult =
  | {
      mode: "rows";
      rows: ReportRow[];
      /** Rows after filtering (before any display concerns). */
      total: number;
      truncated: boolean;
      sourceUnavailable?: string;
    }
  | {
      mode: "grouped";
      groups: ReportGroup[];
      /** Overall aggregate across every filtered row. */
      total: number;
      truncated: boolean;
      sourceUnavailable?: string;
    };

// ---------------------------------------------------------
// Row loading + virtual-field resolution
// ---------------------------------------------------------

type NormalizedRow = {
  id: string;
  /** Raw value per field key (relation fields resolve to display names). */
  values: Record<string, string | number | boolean | null>;
  /** Currency of the row, used to format its money fields. */
  currency: string | null;
};

const ROW_CAP = 2000;

function str(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function num(row: Row, key: string): number | null {
  const value = row[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function fullName(row: Row): string | null {
  const first = str(row, "first_name");
  const last = str(row, "last_name");
  const joined = [first, last].filter(Boolean).join(" ").trim();
  return joined.length > 0 ? joined : null;
}

/** Same stage-name → status rule as the pipeline board. */
function statusForStageName(stageName: string | null): "open" | "won" | "lost" {
  const normalized = (stageName ?? "").trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

async function loadLookup(
  supabase: ServerSupabase,
  table: string,
  workspaceId: string,
  ids: Set<string>,
  label: (row: Row) => string | null,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.size === 0) return map;
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .eq("workspace_id", workspaceId)
    .in("id", [...ids]);
  if (error || !data) return map;
  for (const row of data as Row[]) {
    const id = str(row, "id");
    const name = label(row);
    if (id && name) map.set(id, name);
  }
  return map;
}

async function loadProfiles(
  supabase: ServerSupabase,
  ids: Set<string>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (ids.size === 0) return map;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", [...ids]);
  if (error || !data) return map;
  for (const row of data as Row[]) {
    const id = str(row, "id");
    const name = str(row, "full_name");
    if (id && name) map.set(id, name);
  }
  return map;
}

function collectIds(rows: Row[], key: string): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = str(row, key);
    if (id) ids.add(id);
  }
  return ids;
}

type LoadOutcome = {
  rows: NormalizedRow[];
  truncated: boolean;
  sourceUnavailable?: string;
};

async function loadRows(
  supabase: ServerSupabase,
  workspaceId: string,
  source: ReportSource,
  range: { start: string | null; end: string | null },
): Promise<LoadOutcome> {
  const sourceDef = REPORT_SOURCES[source];

  let query = supabase
    .from(sourceDef.table)
    .select("*")
    .eq("workspace_id", workspaceId);
  if (range.start) query = query.gte(sourceDef.dateField, range.start);
  if (range.end) query = query.lt(sourceDef.dateField, range.end);
  query = query.order(sourceDef.dateField, { ascending: false }).limit(ROW_CAP + 1);

  const { data, error } = await query;
  if (error) {
    return {
      rows: [],
      truncated: false,
      sourceUnavailable: `${sourceDef.label} are not available yet (${error.message}).`,
    };
  }
  const rawRows = ((data ?? []) as Row[]).slice(0, ROW_CAP);
  const truncated = (data ?? []).length > ROW_CAP;

  const normalize = (
    row: Row,
    values: Record<string, string | number | boolean | null>,
    currency: string | null,
  ): NormalizedRow => ({ id: str(row, "id") ?? "", values, currency });

  switch (source) {
    case "contacts": {
      const [companies, owners] = await Promise.all([
        loadLookup(supabase, "companies", workspaceId, collectIds(rawRows, "company_id"), (r) => str(r, "name")),
        loadProfiles(supabase, collectIds(rawRows, "assigned_to")),
      ]);
      return {
        truncated,
        rows: rawRows.map((row) =>
          normalize(
            row,
            {
              name: fullName(row),
              email: str(row, "email"),
              lifecycle_stage: str(row, "lifecycle_stage"),
              lead_status: str(row, "lead_status"),
              lead_score: num(row, "lead_score"),
              source: str(row, "source"),
              company: companies.get(str(row, "company_id") ?? "") ?? null,
              owner: owners.get(str(row, "assigned_to") ?? "") ?? null,
              created_at: str(row, "created_at"),
            },
            null,
          ),
        ),
      };
    }
    case "deals": {
      const [companies, contacts, owners, stages] = await Promise.all([
        loadLookup(supabase, "companies", workspaceId, collectIds(rawRows, "company_id"), (r) => str(r, "name")),
        loadLookup(supabase, "contacts", workspaceId, collectIds(rawRows, "contact_id"), fullName),
        loadProfiles(supabase, collectIds(rawRows, "assigned_to")),
        loadLookup(supabase, "pipeline_stages", workspaceId, collectIds(rawRows, "stage_id"), (r) => str(r, "name")),
      ]);
      return {
        truncated,
        rows: rawRows.map((row) => {
          const stage = stages.get(str(row, "stage_id") ?? "") ?? null;
          return normalize(
            row,
            {
              title: str(row, "title"),
              value: num(row, "value"),
              currency: str(row, "currency"),
              stage,
              status: statusForStageName(stage),
              priority: str(row, "priority"),
              source: str(row, "source"),
              company: companies.get(str(row, "company_id") ?? "") ?? null,
              contact: contacts.get(str(row, "contact_id") ?? "") ?? null,
              owner: owners.get(str(row, "assigned_to") ?? "") ?? null,
              expected_close_date: str(row, "expected_close_date"),
              created_at: str(row, "created_at"),
            },
            str(row, "currency"),
          );
        }),
      };
    }
    case "invoices": {
      const invoiceIds = collectIds(rawRows, "id");
      const itemsByInvoice = new Map<string, { quantity: number | string; unit_price_cents: number }[]>();
      const paidByInvoice = new Map<string, number>();
      if (invoiceIds.size > 0) {
        const [itemsResult, paymentsResult] = await Promise.all([
          supabase
            .from("invoice_items")
            .select("invoice_id, quantity, unit_price_cents")
            .eq("workspace_id", workspaceId)
            .in("invoice_id", [...invoiceIds]),
          supabase
            .from("payments")
            .select("invoice_id, amount_cents")
            .eq("workspace_id", workspaceId)
            .in("invoice_id", [...invoiceIds]),
        ]);
        for (const item of (itemsResult.data ?? []) as Row[]) {
          const invoiceId = str(item, "invoice_id");
          if (!invoiceId) continue;
          const list = itemsByInvoice.get(invoiceId) ?? [];
          list.push({
            quantity: (item.quantity as number | string) ?? 0,
            unit_price_cents: num(item, "unit_price_cents") ?? 0,
          });
          itemsByInvoice.set(invoiceId, list);
        }
        for (const payment of (paymentsResult.data ?? []) as Row[]) {
          const invoiceId = str(payment, "invoice_id");
          if (!invoiceId) continue;
          paidByInvoice.set(
            invoiceId,
            (paidByInvoice.get(invoiceId) ?? 0) + (num(payment, "amount_cents") ?? 0),
          );
        }
      }
      const [companies, contacts, projects] = await Promise.all([
        loadLookup(supabase, "companies", workspaceId, collectIds(rawRows, "company_id"), (r) => str(r, "name")),
        loadLookup(supabase, "contacts", workspaceId, collectIds(rawRows, "contact_id"), fullName),
        loadLookup(supabase, "projects", workspaceId, collectIds(rawRows, "project_id"), (r) => str(r, "name")),
      ]);
      return {
        truncated,
        rows: rawRows.map((row) => {
          const id = str(row, "id") ?? "";
          const totals = computeInvoiceTotals(
            itemsByInvoice.get(id) ?? [],
            num(row, "tax_rate") ?? 0,
            paidByInvoice.get(id) ?? 0,
          );
          return normalize(
            row,
            {
              number: str(row, "number"),
              // Status is resolved like the money fields: the
              // effective status derived from the totals (the one
              // rule — see effectiveInvoiceStatus), so report
              // filters, grouping and counts agree with the rest
              // of the admin app, not with the raw stored flag.
              status: effectiveInvoiceStatus(
                (str(row, "status") ?? "draft") as InvoiceStatus,
                totals,
                str(row, "due_date"),
              ),
              total: totals.totalCents,
              paid: totals.paidCents,
              balance: totals.balanceCents,
              currency: str(row, "currency"),
              company: companies.get(str(row, "company_id") ?? "") ?? null,
              contact: contacts.get(str(row, "contact_id") ?? "") ?? null,
              project: projects.get(str(row, "project_id") ?? "") ?? null,
              issue_date: str(row, "issue_date"),
              due_date: str(row, "due_date"),
            },
            str(row, "currency"),
          );
        }),
      };
    }
    case "payments": {
      const invoiceIds = collectIds(rawRows, "invoice_id");
      const invoiceInfo = new Map<string, { number: string | null; currency: string | null }>();
      if (invoiceIds.size > 0) {
        const { data: invoiceRows } = await supabase
          .from("invoices")
          .select("id, number, currency")
          .eq("workspace_id", workspaceId)
          .in("id", [...invoiceIds]);
        for (const invoice of (invoiceRows ?? []) as Row[]) {
          const id = str(invoice, "id");
          if (id) {
            invoiceInfo.set(id, {
              number: str(invoice, "number"),
              currency: str(invoice, "currency"),
            });
          }
        }
      }
      return {
        truncated,
        rows: rawRows.map((row) => {
          const info = invoiceInfo.get(str(row, "invoice_id") ?? "");
          return normalize(
            row,
            {
              amount: num(row, "amount_cents"),
              method: str(row, "method"),
              reference: str(row, "reference"),
              invoice: info?.number ?? null,
              currency: info?.currency ?? null,
              paid_at: str(row, "paid_at"),
            },
            info?.currency ?? null,
          );
        }),
      };
    }
    case "expenses": {
      const projects = await loadLookup(
        supabase,
        "projects",
        workspaceId,
        collectIds(rawRows, "project_id"),
        (r) => str(r, "name"),
      );
      return {
        truncated,
        rows: rawRows.map((row) =>
          normalize(
            row,
            {
              title: str(row, "title"),
              category: str(row, "category"),
              amount: num(row, "amount_cents"),
              vendor: str(row, "vendor"),
              payment_method: str(row, "payment_method"),
              currency: str(row, "currency"),
              project: projects.get(str(row, "project_id") ?? "") ?? null,
              expense_date: str(row, "expense_date"),
            },
            str(row, "currency"),
          ),
        ),
      };
    }
    case "tasks": {
      const [projects, assignees] = await Promise.all([
        loadLookup(supabase, "projects", workspaceId, collectIds(rawRows, "project_id"), (r) => str(r, "name")),
        loadProfiles(supabase, collectIds(rawRows, "assigned_to")),
      ]);
      return {
        truncated,
        rows: rawRows.map((row) =>
          normalize(
            row,
            {
              title: str(row, "title"),
              status: str(row, "status"),
              priority: str(row, "priority"),
              project: projects.get(str(row, "project_id") ?? "") ?? null,
              assignee: assignees.get(str(row, "assigned_to") ?? "") ?? null,
              due_date: str(row, "due_date"),
              estimate_minutes: num(row, "estimate_minutes"),
              created_at: str(row, "created_at"),
            },
            null,
          ),
        ),
      };
    }
    case "projects": {
      const [companies, managers] = await Promise.all([
        loadLookup(supabase, "companies", workspaceId, collectIds(rawRows, "company_id"), (r) => str(r, "name")),
        loadProfiles(supabase, collectIds(rawRows, "manager_id")),
      ]);
      return {
        truncated,
        rows: rawRows.map((row) =>
          normalize(
            row,
            {
              name: str(row, "name"),
              status: str(row, "status"),
              priority: str(row, "priority"),
              budget: num(row, "budget"),
              currency: str(row, "currency"),
              company: companies.get(str(row, "company_id") ?? "") ?? null,
              manager: managers.get(str(row, "manager_id") ?? "") ?? null,
              start_date: str(row, "start_date"),
              due_date: str(row, "due_date"),
              created_at: str(row, "created_at"),
            },
            str(row, "currency"),
          ),
        ),
      };
    }
  }
}

// ---------------------------------------------------------
// Filtering (uniform semantics, applied in JS so virtual
// fields behave exactly like real columns)
// ---------------------------------------------------------

function isNumericKind(kind: FieldKind): boolean {
  return kind === "number" || kind === "money_cents" || kind === "money_major";
}

function matchesFilter(
  fieldDef: FieldDef,
  raw: string | number | boolean | null,
  operator: FilterOperator,
  value: string | number,
): boolean {
  if (isNumericKind(fieldDef.kind)) {
    const target = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(target)) return false;
    if (raw === null || typeof raw !== "number") return operator === "neq";
    switch (operator) {
      case "eq":
        return raw === target;
      case "neq":
        return raw !== target;
      case "gte":
        return raw >= target;
      case "lte":
        return raw <= target;
      default:
        return false;
    }
  }

  const rawText = raw === null ? "" : String(raw);
  const targetText = String(value ?? "");
  switch (operator) {
    case "eq":
      return rawText.toLowerCase() === targetText.toLowerCase();
    case "neq":
      return rawText.toLowerCase() !== targetText.toLowerCase();
    case "contains":
      return rawText.toLowerCase().includes(targetText.toLowerCase());
    case "gte":
      return rawText >= targetText;
    case "lte":
      return rawText <= targetText;
    default:
      return false;
  }
}

// ---------------------------------------------------------
// Display formatting
// ---------------------------------------------------------

function formatMajor(value: number, currency: string | null): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency ?? ""}`.trim();
  }
}

export function formatCellDisplay(
  fieldDef: FieldDef,
  raw: string | number | boolean | null,
  currency: string | null,
): string {
  if (raw === null || raw === "") return "—";
  switch (fieldDef.kind) {
    case "money_cents":
      return formatMoney(typeof raw === "number" ? raw : Number(raw) || 0, currency ?? "EUR");
    case "money_major":
      return formatMajor(typeof raw === "number" ? raw : Number(raw) || 0, currency);
    case "date":
      return String(raw).slice(0, 10);
    case "datetime": {
      const text = String(raw);
      const datePart = text.slice(0, 10);
      const timePart = text.slice(11, 16);
      return timePart ? `${datePart} ${timePart}` : datePart;
    }
    case "number":
      return typeof raw === "number" ? raw.toLocaleString("en-US") : String(raw);
    case "boolean":
      return raw ? "Yes" : "No";
    default:
      return String(raw);
  }
}

// ---------------------------------------------------------
// Runner
// ---------------------------------------------------------

/**
 * Run a report definition against a workspace. Filters with
 * unknown fields or disallowed operators are ignored here
 * (validateDefinition is what surfaces them to the user);
 * this function never throws on a bad definition.
 */
export async function runReport(
  supabase: ServerSupabase,
  workspaceId: string,
  source: ReportSource,
  definition: ReportDefinition,
): Promise<ReportResult> {
  const sourceDef = REPORT_SOURCES[source];
  const def = normalizeDefinition(definition);
  const range = resolveRange(def.range);

  const loaded = await loadRows(supabase, workspaceId, source, range);
  const unavailable = loaded.sourceUnavailable;

  // Keep only filters that reference real, filterable fields
  // with an allowed operator.
  const activeFilters = def.filters.filter((filter) => {
    const fieldDef = getField(source, filter.field);
    return (
      fieldDef !== undefined &&
      fieldDef.filterable &&
      fieldDef.operators.includes(filter.operator)
    );
  });

  const filtered = loaded.rows.filter((row) =>
    activeFilters.every((filter) => {
      const fieldDef = getField(source, filter.field) as FieldDef;
      return matchesFilter(fieldDef, row.values[filter.field] ?? null, filter.operator, filter.value);
    }),
  );

  const groupField = def.groupBy ? getField(source, def.groupBy) : undefined;

  if (groupField && groupField.groupable) {
    const sumField =
      def.aggregate.fn === "sum" && def.aggregate.field
        ? getField(source, def.aggregate.field)
        : undefined;
    const canSum = Boolean(sumField && sumField.summable);

    const buckets = new Map<string, { label: string; value: number; count: number }>();
    let total = 0;
    for (const row of filtered) {
      const raw = row.values[groupField.key] ?? null;
      const key = raw === null ? "" : String(raw);
      const bucket = buckets.get(key) ?? {
        label: formatCellDisplay(groupField, raw, row.currency),
        value: 0,
        count: 0,
      };
      const contribution = canSum
        ? typeof row.values[sumField?.key ?? ""] === "number"
          ? (row.values[sumField?.key ?? ""] as number)
          : 0
        : 1;
      bucket.value += contribution;
      bucket.count += 1;
      total += contribution;
      buckets.set(key, bucket);
    }

    const groups: ReportGroup[] = [...buckets.entries()]
      .map(([key, bucket]) => ({
        key,
        label: bucket.label,
        value: bucket.value,
        count: bucket.count,
      }))
      .sort((a, b) => b.value - a.value);

    return {
      mode: "grouped",
      groups,
      total,
      truncated: loaded.truncated,
      ...(unavailable ? { sourceUnavailable: unavailable } : {}),
    };
  }

  // Rows mode: the definition's valid columns, or every field
  // when no valid column was chosen.
  const requestedColumns = def.columns.filter((key) => getField(source, key));
  const columnKeys =
    requestedColumns.length > 0
      ? requestedColumns
      : sourceDef.fields.map((f) => f.key);

  const rows: ReportRow[] = filtered.map((row) => {
    const cells: Record<string, ReportCell> = {};
    for (const key of columnKeys) {
      const fieldDef = getField(source, key) as FieldDef;
      const raw = row.values[key] ?? null;
      cells[key] = { raw, display: formatCellDisplay(fieldDef, raw, row.currency) };
    }
    return { id: row.id, cells };
  });

  return {
    mode: "rows",
    rows,
    total: rows.length,
    truncated: loaded.truncated,
    ...(unavailable ? { sourceUnavailable: unavailable } : {}),
  };
}
