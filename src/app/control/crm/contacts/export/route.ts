import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { toCsvRow } from "../csv";
import type { ContactDepth } from "../types";

export const preferredRegion = "icn1"; // Run beside the Supabase DB (Seoul, ap-northeast-2) — set 2026-12-08

// Authenticated route: exports every non-archived contact in the active
// workspace as a CSV download. Reads the session (cookies) on every
// request, which keeps it dynamic under Cache Components.

const PAGE_SIZE = 1000;

type ExportRow = ContactDepth & {
  companies: { name: string } | null;
};

const HEADERS = [
  "First name",
  "Last name",
  "Email",
  "Phone",
  "Secondary phone",
  "Company",
  "Job title",
  "Department",
  "Lifecycle stage",
  "Lead status",
  "Lead score",
  "Source",
  "Website",
  "City",
  "Country",
  "Created",
];

export async function GET() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  // Probe whether the CRM-depth columns are live yet. If they are not,
  // fall back to the legacy column set (and no archive filter) so the
  // export keeps working before the migration runs.
  const probe = await supabase
    .from("contacts")
    .select("id, archived_at")
    .eq("workspace_id", context.workspace.id)
    .limit(1);
  const depthReady = !probe.error;

  const rows: ExportRow[] = [];
  let from = 0;

  for (;;) {
    let query = supabase
      .from("contacts")
      .select("*, companies(name)")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (depthReady) {
      query = query.is("archived_at", null);
    }

    const { data, error } = await query;
    if (error || !data || data.length === 0) break;

    rows.push(...(data as ExportRow[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  const lines: string[] = [toCsvRow(HEADERS)];
  for (const contact of rows) {
    lines.push(
      toCsvRow([
        contact.first_name,
        contact.last_name,
        contact.email,
        contact.phone,
        contact.secondary_phone ?? null,
        contact.companies?.name ?? null,
        contact.job_title,
        contact.department ?? null,
        contact.lifecycle_stage,
        contact.lead_status ?? null,
        contact.lead_score ?? null,
        contact.source,
        contact.website ?? null,
        contact.city ?? null,
        contact.country ?? null,
        contact.created_at
          ? new Date(contact.created_at).toISOString().slice(0, 10)
          : null,
      ])
    );
  }

  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contacts.csv"',
      "Cache-Control": "no-store",
    },
  });
}
