"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dollarsToCents } from "@/lib/control/invoicing";
import {
  RECURRING_FREQUENCIES,
  generateDueInvoices,
  parseRecurringItems,
  todayString,
  type RecurringFrequency,
  type RecurringInvoice,
} from "@/lib/control/recurring";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function numberOr(formData: FormData, key: string, fallback: number): number {
  const raw = text(formData, key);
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function listPath(): string {
  return "/control/finance/recurring";
}

function detailPath(id: string): string {
  return `/control/finance/recurring/${id}`;
}

function frequency(value: string | null): RecurringFrequency {
  return (RECURRING_FREQUENCIES as readonly string[]).includes(value ?? "")
    ? (value as RecurringFrequency)
    : "monthly";
}

function isDateString(value: string | null): value is string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function loadTemplate(
  supabase: SupabaseServerClient,
  workspaceId: string,
  id: string
): Promise<RecurringInvoice | null> {
  const { data } = await supabase
    .from("recurring_invoices")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  const row = data as RecurringInvoice;
  return { ...row, items: parseRecurringItems(row.items) };
}

export async function createTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect(`${listPath()}?error=missing-name`);
  }

  const today = todayString();

  const { data, error } = await supabase
    .from("recurring_invoices")
    .insert({
      workspace_id: context.workspace.id,
      name,
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      frequency: frequency(text(formData, "frequency")),
      currency: "EUR",
      start_date: today,
      next_run_date: today,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=create-failed`);
  }

  revalidatePath(listPath());
  redirect(detailPath(data.id));
}

export async function updateTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const template = await loadTemplate(supabase, workspaceId, id);
  if (!template) {
    redirect(`${listPath()}?error=not-found`);
  }

  const name = text(formData, "name");
  if (!name) {
    redirect(`${detailPath(id)}?error=missing-name`);
  }

  const startDate = text(formData, "start_date");
  if (!isDateString(startDate)) {
    redirect(`${detailPath(id)}?error=invalid-dates`);
  }

  const endDateRaw = text(formData, "end_date");
  const endDate = isDateString(endDateRaw) ? endDateRaw : null;
  if (endDate && endDate < startDate) {
    redirect(`${detailPath(id)}?error=end-before-start`);
  }

  const dueDaysRaw = text(formData, "due_days");
  const dueDaysParsed =
    dueDaysRaw === null ? NaN : Number.parseInt(dueDaysRaw, 10);
  const dueDays =
    Number.isFinite(dueDaysParsed) && dueDaysParsed >= 0
      ? dueDaysParsed
      : template.due_days;

  const { error } = await supabase
    .from("recurring_invoices")
    .update({
      name,
      contact_id: text(formData, "contact_id"),
      company_id: text(formData, "company_id"),
      project_id: text(formData, "project_id"),
      currency: text(formData, "currency") ?? template.currency,
      tax_rate: numberOr(formData, "tax_rate", 0),
      frequency: frequency(text(formData, "frequency")),
      due_days: dueDays,
      start_date: startDate,
      end_date: endDate,
      // A template that has never generated follows its start date;
      // once it is running, the stored next run date is the schedule
      // and is only advanced by generation itself.
      next_run_date:
        template.generated_count === 0 ? startDate : template.next_run_date,
    })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${detailPath(id)}?error=update-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(detailPath(id));
  redirect(detailPath(id));
}

export async function addTemplateItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const templateId = text(formData, "template_id");
  if (!templateId) {
    redirect(listPath());
  }

  const template = await loadTemplate(supabase, workspaceId, templateId);
  if (!template) {
    redirect(`${listPath()}?error=not-found`);
  }

  const productId = text(formData, "product_id");
  let description = text(formData, "description");
  let unitPriceCents = dollarsToCents(text(formData, "unit_price"));

  // A picked product fills in the description and price when left blank.
  if (productId) {
    const { data: product } = await supabase
      .from("products")
      .select("name, price_cents")
      .eq("id", productId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();

    if (product) {
      if (!description) description = product.name as string;
      if (unitPriceCents === null)
        unitPriceCents = product.price_cents as number;
    }
  }

  if (!description) {
    redirect(`${detailPath(templateId)}?error=item-missing-description`);
  }

  const items = [
    ...template.items,
    {
      description,
      quantity: numberOr(formData, "quantity", 1) || 1,
      unit_price_cents: unitPriceCents ?? 0,
      product_id: productId,
    },
  ];

  const { error } = await supabase
    .from("recurring_invoices")
    .update({ items })
    .eq("id", templateId)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${detailPath(templateId)}?error=item-failed`);
  }

  revalidatePath(detailPath(templateId));
  redirect(detailPath(templateId));
}

export async function removeTemplateItem(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const templateId = text(formData, "template_id");
  const indexRaw = text(formData, "item_index");
  if (!templateId || indexRaw === null) {
    redirect(listPath());
  }

  const template = await loadTemplate(supabase, workspaceId, templateId);
  if (!template) {
    redirect(`${listPath()}?error=not-found`);
  }

  const index = Number.parseInt(indexRaw, 10);
  if (!Number.isFinite(index) || index < 0 || index >= template.items.length) {
    redirect(detailPath(templateId));
  }

  const items = template.items.filter((_, i) => i !== index);

  const { error } = await supabase
    .from("recurring_invoices")
    .update({ items })
    .eq("id", templateId)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${detailPath(templateId)}?error=item-failed`);
  }

  revalidatePath(detailPath(templateId));
  redirect(detailPath(templateId));
}

async function setTemplateStatus(
  formData: FormData,
  status: "active" | "paused" | "ended"
) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const { error } = await supabase
    .from("recurring_invoices")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  const fromDetail = text(formData, "from_detail") === "1";
  if (error) {
    redirect(
      fromDetail
        ? `${detailPath(id)}?error=update-failed`
        : `${listPath()}?error=update-failed`
    );
  }

  revalidatePath(listPath());
  revalidatePath(detailPath(id));
  redirect(fromDetail ? detailPath(id) : listPath());
}

export async function pauseTemplate(formData: FormData) {
  await setTemplateStatus(formData, "paused");
}

export async function resumeTemplate(formData: FormData) {
  await setTemplateStatus(formData, "active");
}

export async function endTemplate(formData: FormData) {
  await setTemplateStatus(formData, "ended");
}

export async function deleteTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const { error } = await supabase
    .from("recurring_invoices")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${listPath()}?error=delete-failed`);
  }

  revalidatePath(listPath());
  redirect(listPath());
}

function generationRedirect(result: {
  generated: { invoiceNumber: string }[];
  errors: unknown[];
}): string {
  const params = new URLSearchParams();
  if (result.generated.length > 0) {
    params.set("generated", String(result.generated.length));
    params.set(
      "numbers",
      result.generated
        .slice(0, 20)
        .map((entry) => entry.invoiceNumber)
        .join(", ")
    );
  }
  if (result.errors.length > 0) {
    params.set("failed", String(result.errors.length));
  }
  const query = params.toString();
  return query ? `${listPath()}?${query}` : listPath();
}

export async function generateDue(formData: FormData) {
  void formData;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const result = await generateDueInvoices(
    supabase,
    context.workspace.id,
    context.userId
  );

  revalidatePath(listPath());
  revalidatePath("/control/invoices");
  redirect(generationRedirect(result));
}

export async function generateTemplateNow(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const result = await generateDueInvoices(
    supabase,
    context.workspace.id,
    context.userId,
    { templateId: id }
  );

  revalidatePath(listPath());
  revalidatePath(detailPath(id));
  revalidatePath("/control/invoices");

  if (result.generated.length === 0 && result.errors.length === 0) {
    // The template was not due (paused, ended, or its next run date is
    // still ahead) — generation only ever creates due periods.
    redirect(`${listPath()}?info=not-due`);
  }

  redirect(generationRedirect(result));
}
