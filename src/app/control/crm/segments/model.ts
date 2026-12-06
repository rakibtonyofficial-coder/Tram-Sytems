// Shared segment condition model: used by the server actions
// (validation), the evaluation helper (query building) and the
// client-side filter builder (field/operator metadata). Pure data —
// no server-only imports, so client components can import it safely.

export type SegmentMatch = "all" | "any";

export type SegmentCondition = {
  field: string;
  op: string;
  value: string;
};

export type SegmentFilters = {
  match: SegmentMatch;
  conditions: SegmentCondition[];
};

export type Segment = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  filters: SegmentFilters;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export const LIFECYCLE_STAGES = [
  "lead",
  "prospect",
  "customer",
  "partner",
  "inactive",
] as const;

export const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "unqualified",
  "nurturing",
  "converted",
  "lost",
] as const;

export type SegmentFieldKind =
  | "stage"
  | "leadStatus"
  | "text"
  | "company"
  | "member"
  | "tag"
  | "date"
  | "number";

export type SegmentField = {
  label: string;
  kind: SegmentFieldKind;
  ops: Array<{ value: string; label: string }>;
};

// The condition model, exactly as specified: field -> allowed ops.
export const SEGMENT_FIELDS: Record<string, SegmentField> = {
  lifecycle_stage: {
    label: "Lifecycle stage",
    kind: "stage",
    ops: [{ value: "eq", label: "is" }],
  },
  lead_status: {
    label: "Lead status",
    kind: "leadStatus",
    ops: [{ value: "eq", label: "is" }],
  },
  source: {
    label: "Source",
    kind: "text",
    ops: [
      { value: "eq", label: "is exactly" },
      { value: "contains", label: "contains" },
    ],
  },
  company_id: {
    label: "Company",
    kind: "company",
    ops: [{ value: "eq", label: "is" }],
  },
  assigned_to: {
    label: "Assigned to",
    kind: "member",
    ops: [{ value: "eq", label: "is" }],
  },
  tag: {
    label: "Tag",
    kind: "tag",
    ops: [{ value: "has", label: "has tag" }],
  },
  created_at: {
    label: "Created date",
    kind: "date",
    ops: [
      { value: "after", label: "after" },
      { value: "before", label: "before" },
    ],
  },
  lead_score: {
    label: "Lead score",
    kind: "number",
    ops: [
      { value: "gte", label: "at least" },
      { value: "lte", label: "at most" },
    ],
  },
};

export const SEGMENT_FIELD_KEYS = Object.keys(SEGMENT_FIELDS);

export function isValidCondition(condition: SegmentCondition): boolean {
  const field = SEGMENT_FIELDS[condition.field];
  if (!field) return false;
  if (!field.ops.some((op) => op.value === condition.op)) return false;
  if (typeof condition.value !== "string" || condition.value.trim() === "") {
    return false;
  }
  if (condition.field === "lead_score") {
    return Number.isFinite(Number(condition.value));
  }
  if (condition.field === "created_at") {
    return !Number.isNaN(Date.parse(condition.value));
  }
  return true;
}

// Leniently coerce a stored jsonb value into a safe SegmentFilters
// shape (used when reading segments back from the database).
export function parseSegmentFilters(raw: unknown): SegmentFilters {
  if (!raw || typeof raw !== "object") {
    return { match: "all", conditions: [] };
  }
  const record = raw as Record<string, unknown>;
  const match: SegmentMatch = record.match === "any" ? "any" : "all";
  const rawConditions = Array.isArray(record.conditions)
    ? record.conditions
    : [];
  const conditions: SegmentCondition[] = [];
  for (const item of rawConditions) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const condition: SegmentCondition = {
      field: typeof entry.field === "string" ? entry.field : "",
      op: typeof entry.op === "string" ? entry.op : "",
      value: typeof entry.value === "string" ? entry.value : "",
    };
    if (isValidCondition(condition)) {
      conditions.push({ ...condition, value: condition.value.trim() });
    }
  }
  return { match, conditions };
}

// Strict validation for saving: returns null when the submitted shape
// is not a filters object at all. Individual conditions that fail the
// field/op whitelist or carry an empty value are dropped.
export function validateSegmentFilters(raw: unknown): SegmentFilters | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.match !== undefined && record.match !== "all" && record.match !== "any") {
    return null;
  }
  if (record.conditions !== undefined && !Array.isArray(record.conditions)) {
    return null;
  }
  return parseSegmentFilters(raw);
}
