"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

// Sales targets live in sales_targets (one row per workspace per month,
// month stored as 'YYYY-MM'). The table arrives with the Sales migration
// (supabase/migrations/20261207002000_sales.sql); until it runs, the
// upsert errors and we surface that honestly instead of claiming success.

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const PERIODS = ["month", "quarter", "year"] as const;

export async function upsertTarget(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const month = String(formData.get("month") ?? "");
  const rawPeriod = String(formData.get("period") ?? "month");
  const period = (PERIODS as readonly string[]).includes(rawPeriod)
    ? rawPeriod
    : "month";
  const anchor = MONTH_RE.test(month) ? month : "";
  const back = (extra: string) =>
    `/control/sales/forecasting?period=${period}${anchor ? `&anchor=${anchor}` : ""}${extra}`;

  const amount = Number(String(formData.get("amount") ?? ""));
  const currency = String(formData.get("currency") ?? "")
    .trim()
    .toUpperCase();

  if (
    !MONTH_RE.test(month) ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    redirect(back("&error=invalid-target"));
  }

  const { error } = await supabase.from("sales_targets").upsert(
    {
      workspace_id: context.workspace.id,
      month,
      amount,
      currency,
    },
    { onConflict: "workspace_id,month" },
  );

  if (error) {
    redirect(back("&error=target-failed"));
  }

  revalidatePath("/control/sales/forecasting");
  redirect(back("&saved=target"));
}
