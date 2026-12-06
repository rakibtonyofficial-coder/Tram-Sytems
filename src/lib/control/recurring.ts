import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type RecurringFrequency = "weekly" | "monthly" | "quarterly" | "yearly";
export type RecurringStatus = "active" | "paused" | "ended";

export const RECURRING_FREQUENCIES: RecurringFrequency[] = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
];

/** One line item stored inside a template's `items` jsonb. */
export type RecurringItem = {
  description: string;
  quantity: number;
  unit_price_cents: number;
  product_id: string | null;
};

export type RecurringInvoice = {
  id: string;
  workspace_id: string;
  name: string;
  contact_id: string | null;
  company_id: string | null;
  project_id: string | null;
  currency: string;
  tax_rate: number;
  items: RecurringItem[];
  frequency: RecurringFrequency;
  due_days: number;
  start_date: string;
  next_run_date: string;
  end_date: string | null;
  status: RecurringStatus;
  last_generated_at: string | null;
  generated_count: number;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type GeneratedInvoice = {
  templateName: string;
  invoiceNumber: string;
  invoiceId: string;
};

export type GenerationError = {
  templateName: string;
  message: string;
};

export type GenerateDueResult = {
  generated: GeneratedInvoice[];
  templatesProcessed: number;
  errors: GenerationError[];
};

/** Catch-up cap: at most this many invoices per template per run. */
export const MAX_GENERATIONS_PER_RUN = 12;

/* ------------------------------------------------------------------ */
/* Date helpers — all dates are ISO `YYYY-MM-DD` strings, handled in   */
/* UTC so results never drift with the server's local timezone.        */
/* ------------------------------------------------------------------ */

export function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function toDateString(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/** Add months, clamping the day to the target month's last day
 *  (e.g. Jan 31 + 1 month → Feb 28/29, never Mar 2/3). */
export function addMonthsClamped(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index % 12; // 0-based
  const lastDay = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();
  return toDateString(targetYear, targetMonth + 1, Math.min(day, lastDay));
}

/** The run date one period after `date` for the given frequency. */
export function advanceDate(date: string, frequency: RecurringFrequency): string {
  switch (frequency) {
    case "weekly":
      return addDays(date, 7);
    case "monthly":
      return addMonthsClamped(date, 1);
    case "quarterly":
      return addMonthsClamped(date, 3);
    case "yearly":
      return addMonthsClamped(date, 12);
  }
}

/**
 * How many invoices a "Generate due" run would create for this template
 * right now: one per scheduled period from next_run_date up to today,
 * never past end_date, capped at MAX_GENERATIONS_PER_RUN. Pure
 * simulation — used by the page banner so the number shown before
 * generating matches what generation will do.
 */
export function countDuePeriods(
  template: Pick<RecurringInvoice, "next_run_date" | "end_date" | "frequency">,
  today: string
): number {
  let count = 0;
  let runDate = template.next_run_date;
  while (runDate <= today && count < MAX_GENERATIONS_PER_RUN) {
    if (template.end_date && runDate > template.end_date) break;
    count += 1;
    runDate = advanceDate(runDate, template.frequency);
  }
  return count;
}

/** Defensively parse the `items` jsonb of a template row. */
export function parseRecurringItems(raw: unknown): RecurringItem[] {
  if (!Array.isArray(raw)) return [];
  const items: RecurringItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const quantity = Number(record.quantity);
    const unitPrice = Number(record.unit_price_cents);
    items.push({
      description:
        typeof record.description === "string" ? record.description : "",
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
      unit_price_cents:
        Number.isFinite(unitPrice) && unitPrice >= 0
          ? Math.round(unitPrice)
          : 0,
      product_id:
        typeof record.product_id === "string" ? record.product_id : null,
    });
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Generation                                                          */
/* ------------------------------------------------------------------ */

/**
 * Generate every due invoice for the workspace's active recurring
 * templates, under the signed-in member's session (there is no
 * background scheduler with database access — generation is always
 * triggered from the Recurring page).
 *
 * Idempotency: a template's next_run_date is persisted after EVERY
 * invoice created, and the loop is driven by that stored date, so
 * re-running never creates the same period twice. One failing template
 * never stops the others — its error is collected in the result.
 */
export async function generateDueInvoices(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
  { templateId }: { templateId?: string } = {}
): Promise<GenerateDueResult> {
  const today = todayString();
  const generated: GeneratedInvoice[] = [];
  const errors: GenerationError[] = [];
  let templatesProcessed = 0;

  let query = supabase
    .from("recurring_invoices")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .lte("next_run_date", today)
    .order("next_run_date", { ascending: true });
  if (templateId) {
    query = query.eq("id", templateId);
  }

  const { data, error } = await query;
  if (error) {
    return {
      generated,
      templatesProcessed,
      errors: [
        {
          templateName: "Recurring billing",
          message: "The recurring templates could not be loaded.",
        },
      ],
    };
  }

  const templates = (data ?? []) as RecurringInvoice[];

  // Invoice numbers follow the workspace count method used by the
  // Invoices module (INV- + zero-padded count + 1). The counter is
  // fetched once and advanced locally for each invoice this run makes.
  const { count } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  let invoiceSequence = count ?? 0;

  for (const template of templates) {
    templatesProcessed += 1;
    try {
      const items = parseRecurringItems(template.items).filter(
        (item) => item.description.trim().length > 0
      );
      if (items.length === 0) {
        // Nothing billable yet — leave next_run_date untouched so the
        // template stays due and can be fixed, and say why it skipped.
        errors.push({
          templateName: template.name,
          message: "Template has no line items yet — nothing was generated.",
        });
        continue;
      }

      let runDate = template.next_run_date;
      let generatedCount = template.generated_count;
      let made = 0;

      while (runDate <= today && made < MAX_GENERATIONS_PER_RUN) {
        if (template.end_date && runDate > template.end_date) break;

        invoiceSequence += 1;
        const number = `INV-${String(invoiceSequence).padStart(4, "0")}`;
        const issueDate = runDate;
        const dueDate = addDays(issueDate, template.due_days);

        const { data: invoice, error: invoiceError } = await supabase
          .from("invoices")
          .insert({
            workspace_id: workspaceId,
            number,
            company_id: template.company_id,
            contact_id: template.contact_id,
            project_id: template.project_id,
            status: "draft",
            issue_date: issueDate,
            due_date: dueDate,
            tax_rate: template.tax_rate,
            currency: template.currency,
            created_by: userId,
          })
          .select("id")
          .single();

        if (invoiceError || !invoice) {
          throw new Error("The invoice could not be created.");
        }

        const { error: itemsError } = await supabase
          .from("invoice_items")
          .insert(
            items.map((item) => ({
              workspace_id: workspaceId,
              invoice_id: invoice.id,
              product_id: item.product_id,
              description: item.description,
              quantity: item.quantity,
              unit_price_cents: item.unit_price_cents,
            }))
          );

        if (itemsError) {
          // Roll the orphan draft back so a retry starts clean.
          await supabase
            .from("invoices")
            .delete()
            .eq("id", invoice.id)
            .eq("workspace_id", workspaceId);
          throw new Error("The invoice line items could not be saved.");
        }

        generated.push({
          templateName: template.name,
          invoiceNumber: number,
          invoiceId: invoice.id,
        });

        runDate = advanceDate(runDate, template.frequency);
        made += 1;
        generatedCount += 1;

        // Persist progress after each invoice: this stored date is
        // what makes a re-run skip periods already generated.
        const { error: progressError } = await supabase
          .from("recurring_invoices")
          .update({
            next_run_date: runDate,
            generated_count: generatedCount,
            last_generated_at: new Date().toISOString(),
          })
          .eq("id", template.id)
          .eq("workspace_id", workspaceId);

        if (progressError) {
          throw new Error(
            "The invoice was created but the template schedule could not be advanced."
          );
        }
      }

      // The schedule has run past the template's end date: close it out.
      if (template.end_date && runDate > template.end_date) {
        await supabase
          .from("recurring_invoices")
          .update({ status: "ended", next_run_date: runDate })
          .eq("id", template.id)
          .eq("workspace_id", workspaceId);
      }
    } catch (caught) {
      errors.push({
        templateName: template.name,
        message:
          caught instanceof Error
            ? caught.message
            : "Generation failed for this template.",
      });
    }
  }

  return { generated, templatesProcessed, errors };
}
