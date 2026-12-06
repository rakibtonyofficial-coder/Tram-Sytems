// Server-side segment evaluation. Given a workspace's stored
// filters, resolve the matching contact id set condition by
// condition (intersect for match=all, union for match=any), then
// load those contacts. Archived contacts are always excluded.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  parseSegmentFilters,
  type SegmentCondition,
  type SegmentFilters,
} from "./model";

export type SegmentContact = {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  lifecycle_stage: string;
  company_id: string | null;
  lead_status: string | null;
  source: string | null;
  created_at: string;
};

export type SegmentEvaluation = {
  contacts: SegmentContact[];
  total: number;
  error: boolean;
};

const CONTACT_COLUMNS =
  "id, first_name, last_name, email, phone, lifecycle_stage, company_id, lead_status, source, created_at";

// Safety caps so a runaway segment can never pull an unbounded id
// set into memory. 200 rows are shown by default; the CSV export
// passes a much larger limit.
const MAX_CANDIDATE_IDS = 5000;
const LOAD_CHUNK = 500;
export const SEGMENT_DISPLAY_LIMIT = 200;

function escapeIlike(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

function dateBoundary(value: string, op: "after" | "before"): string {
  // Date inputs submit YYYY-MM-DD: "after" means strictly past the
  // end of that day, "before" strictly before its start (UTC).
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return op === "after" ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`;
  }
  return value;
}

// Candidate contact ids for a single condition, or null on error.
async function conditionContactIds(
  supabase: SupabaseClient,
  workspaceId: string,
  condition: SegmentCondition
): Promise<Set<string> | null> {
  if (condition.field === "tag") {
    const { data, error } = await supabase
      .from("contact_tags")
      .select("contact_id")
      .eq("workspace_id", workspaceId)
      .eq("tag_id", condition.value)
      .limit(MAX_CANDIDATE_IDS);
    if (error) return null;
    return new Set((data ?? []).map((row) => row.contact_id as string));
  }

  let query = supabase
    .from("contacts")
    .select("id")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null);

  switch (condition.field) {
    case "lifecycle_stage":
      query = query.eq("lifecycle_stage", condition.value);
      break;
    case "lead_status":
      query = query.eq("lead_status", condition.value);
      break;
    case "source":
      query =
        condition.op === "contains"
          ? query.ilike("source", `%${escapeIlike(condition.value)}%`)
          : query.eq("source", condition.value);
      break;
    case "company_id":
      query = query.eq("company_id", condition.value);
      break;
    case "assigned_to":
      query = query.eq("assigned_to", condition.value);
      break;
    case "created_at":
      query =
        condition.op === "after"
          ? query.gt("created_at", dateBoundary(condition.value, "after"))
          : query.lt("created_at", dateBoundary(condition.value, "before"));
      break;
    case "lead_score": {
      const score = Number(condition.value);
      query =
        condition.op === "gte"
          ? query.gte("lead_score", score)
          : query.lte("lead_score", score);
      break;
    }
    default:
      return new Set();
  }

  const { data, error } = await query.limit(MAX_CANDIDATE_IDS);
  if (error) return null;
  return new Set((data ?? []).map((row) => row.id as string));
}

export async function evaluateSegment(
  supabase: SupabaseClient,
  workspaceId: string,
  rawFilters: unknown,
  options?: { limit?: number }
): Promise<SegmentEvaluation> {
  const filters: SegmentFilters = parseSegmentFilters(rawFilters);
  const limit = options?.limit ?? SEGMENT_DISPLAY_LIMIT;

  // No conditions: every non-archived contact in the workspace.
  if (filters.conditions.length === 0) {
    const { data, error, count } = await supabase
      .from("contacts")
      .select(CONTACT_COLUMNS, { count: "exact" })
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { contacts: [], total: 0, error: true };
    const contacts = (data ?? []) as SegmentContact[];
    return { contacts, total: count ?? contacts.length, error: false };
  }

  const sets: Array<Set<string>> = [];
  for (const condition of filters.conditions) {
    const ids = await conditionContactIds(supabase, workspaceId, condition);
    if (ids === null) return { contacts: [], total: 0, error: true };
    sets.push(ids);
  }

  let combined: Set<string>;
  if (filters.match === "any") {
    combined = new Set<string>();
    for (const set of sets) {
      for (const id of set) combined.add(id);
    }
  } else {
    combined = new Set(sets[0] ?? []);
    for (const set of sets.slice(1)) {
      for (const id of combined) {
        if (!set.has(id)) combined.delete(id);
      }
    }
  }

  if (combined.size === 0) {
    return { contacts: [], total: 0, error: false };
  }

  // Load the matched contacts in chunks. The archived filter is
  // applied again here so tag-based matches (which cannot filter
  // archived at the candidate stage) are still excluded, and the
  // total reflects only live contacts.
  const ids = Array.from(combined);
  const rows: SegmentContact[] = [];
  for (let start = 0; start < ids.length; start += LOAD_CHUNK) {
    const chunk = ids.slice(start, start + LOAD_CHUNK);
    const { data, error } = await supabase
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .in("id", chunk);
    if (error) return { contacts: [], total: 0, error: true };
    rows.push(...((data ?? []) as SegmentContact[]));
  }

  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { contacts: rows.slice(0, limit), total: rows.length, error: false };
}
