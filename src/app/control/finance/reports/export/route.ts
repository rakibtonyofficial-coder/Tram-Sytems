import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { toCsvRow } from "../../../crm/contacts/csv";
import {
  isReportPreset,
  loadFinanceReport,
  type ReportPreset,
} from "../compute";

export const preferredRegion = "icn1"; // Run beside the Supabase DB (Seoul, ap-northeast-2) — set 2026-12-08

// Authenticated route: exports the P&L summary + monthly breakdown for
// the selected period as a CSV download, in the report's headline
// currency. Reads the session (cookies) on every request, which keeps
// it dynamic under Cache Components. Calculation bases match the
// reports page exactly (see ../compute.ts).

function major(cents: number): string {
  return (cents / 100).toFixed(2);
}

export async function GET(request: Request) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const rangeParam = new URL(request.url).searchParams.get("range") ?? undefined;
  const preset: ReportPreset = isReportPreset(rangeParam) ? rangeParam : "this-month";

  const report = await loadFinanceReport(supabase, context.workspace.id, preset);
  const currency = report.headlineCurrency;

  const lines: string[] = [
    toCsvRow(["Brand You Brain — Profit & Loss export"]),
    toCsvRow(["Workspace", context.workspace.name]),
    toCsvRow(["Period", report.period.label]),
    toCsvRow(["Currency", currency]),
    toCsvRow([]),
    toCsvRow(["Summary"]),
    toCsvRow(["Collected income (payments received)", major(report.collectedCents)]),
    toCsvRow(["Expenses", major(report.expensesCents)]),
    toCsvRow(["Net (collected - expenses)", major(report.netCents)]),
    toCsvRow(["Issued (invoiced, for context)", major(report.issuedCents)]),
    toCsvRow([]),
    toCsvRow(["Monthly breakdown"]),
    toCsvRow(["Month", "Collected", "Expenses", "Net"]),
  ];

  for (const line of report.monthly) {
    lines.push(
      toCsvRow([
        line.label,
        major(line.collectedCents),
        major(line.expensesCents),
        major(line.netCents),
      ]),
    );
  }

  lines.push(
    toCsvRow([
      "Total",
      major(report.collectedCents),
      major(report.expensesCents),
      major(report.netCents),
    ]),
    toCsvRow([]),
    toCsvRow([
      "Notes",
      "Collected = payments summed by payment date. Issued = invoice totals (items + tax) by issue date, excluding drafts and voids. Expenses summed by expense date. Currencies are never merged; this file uses the headline currency only.",
    ]),
  );

  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="profit-and-loss-${preset}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
