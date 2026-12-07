import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { evaluateSegment } from "../../evaluate";

export const preferredRegion = "icn1"; // Run beside the Supabase DB (Seoul, ap-northeast-2) — set 2026-12-08

// Streams the segment's matching contacts as a CSV download.
// Columns mirror the contacts export: First name, Last name,
// Email, Phone, Company, Lifecycle stage, Lead status, Source,
// Created.

function csvCell(value: string | null | undefined): string {
  const text = value ?? "";
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "segment";
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;

  const { data: segment, error } = await supabase
    .from("segments")
    .select("id, name, filters")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (error) {
    return new Response("Segments are not available yet.", { status: 503 });
  }
  if (!segment) {
    return new Response("Segment not found.", { status: 404 });
  }

  const evaluation = await evaluateSegment(
    supabase,
    context.workspace.id,
    segment.filters,
    { limit: 100_000 }
  );
  if (evaluation.error) {
    return new Response("This segment could not be evaluated.", {
      status: 500,
    });
  }

  // Resolve company names for the matched contacts.
  const companyIds = Array.from(
    new Set(
      evaluation.contacts
        .map((contact) => contact.company_id)
        .filter((value): value is string => Boolean(value))
    )
  );
  const companyNameById = new Map<string, string>();
  if (companyIds.length > 0) {
    const { data: companyRows } = await supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .in("id", companyIds);
    for (const company of companyRows ?? []) {
      companyNameById.set(company.id as string, company.name as string);
    }
  }

  const header = [
    "First name",
    "Last name",
    "Email",
    "Phone",
    "Company",
    "Lifecycle stage",
    "Lead status",
    "Source",
    "Created",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const contact of evaluation.contacts) {
    lines.push(
      [
        csvCell(contact.first_name),
        csvCell(contact.last_name),
        csvCell(contact.email),
        csvCell(contact.phone),
        csvCell(
          contact.company_id
            ? (companyNameById.get(contact.company_id) ?? "")
            : ""
        ),
        csvCell(contact.lifecycle_stage),
        csvCell(contact.lead_status),
        csvCell(contact.source),
        csvCell(contact.created_at.slice(0, 10)),
      ].join(",")
    );
  }

  const csv = lines.join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugify(segment.name as string)}.csv"`,
    },
  });
}
