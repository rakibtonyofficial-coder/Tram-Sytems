"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { dollarsToCents } from "@/lib/control/invoicing";
import {
  EXPENSES_PATH,
  MAX_RECEIPT_BYTES,
  RECEIPTS_BUCKET,
  isPaymentMethod,
  type Expense,
} from "./lib";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function expensePath(id: string): string {
  return `${EXPENSES_PATH}/${id}`;
}

// Strip any path components and characters that are unsafe in a
// storage key, keeping a readable base name + extension. (Same
// approach as the project files upload.)
function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^\.+/, "")
    .replace(/^-+/, "");
  return cleaned.length > 0 ? cleaned : "file";
}

function isAllowedReceipt(file: File): boolean {
  return file.type.startsWith("image/") || file.type === "application/pdf";
}

// Upload a receipt into the private bucket under
// "<workspace_id>/receipts/<timestamp>-<file>" — the storage
// policies key on the first path segment (the workspace id).
async function uploadReceipt(
  supabase: SupabaseServerClient,
  workspaceId: string,
  file: File
): Promise<string> {
  const storagePath = `${workspaceId}/receipts/${Date.now()}-${sanitizeFilename(file.name)}`;
  const { error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });
  if (error) {
    throw new Error("receipt-upload-failed");
  }
  return storagePath;
}

type ExpenseFields = {
  title: string;
  category: string;
  amount_cents: number;
  currency: string;
  expense_date: string;
  vendor: string | null;
  payment_method: string;
  project_id: string | null;
  description: string | null;
};

// Parse + validate the shared expense form fields. Returns either the
// fields or the error code to bounce back with.
function parseExpenseFields(
  formData: FormData
): { fields: ExpenseFields } | { error: string } {
  const title = text(formData, "title");
  if (!title) return { error: "missing-title" };

  const amountCents = dollarsToCents(text(formData, "amount"));
  if (amountCents === null || amountCents <= 0) {
    return { error: "invalid-amount" };
  }

  const expenseDate = text(formData, "expense_date");
  if (!expenseDate || !/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
    return { error: "invalid-date" };
  }

  const paymentMethod = text(formData, "payment_method") ?? "cash";
  if (!isPaymentMethod(paymentMethod)) {
    return { error: "invalid-payment-method" };
  }

  return {
    fields: {
      title,
      category: text(formData, "category") ?? "General",
      amount_cents: amountCents,
      currency: text(formData, "currency") ?? "BDT",
      expense_date: expenseDate,
      vendor: text(formData, "vendor"),
      payment_method: paymentMethod,
      project_id: text(formData, "project_id"),
      description: text(formData, "description"),
    },
  };
}

// Validate an optional receipt file from the form. Returns the file
// when one was provided, null when the input was left empty, or an
// error code for an oversized / unsupported file.
function parseReceiptFile(
  formData: FormData
): { file: File | null } | { error: string } {
  const raw = formData.get("receipt");
  if (!(raw instanceof File) || raw.size === 0) {
    return { file: null };
  }
  if (raw.size > MAX_RECEIPT_BYTES) return { error: "receipt-too-large" };
  if (!isAllowedReceipt(raw)) return { error: "receipt-type" };
  return { file: raw };
}

async function loadExpense(
  supabase: SupabaseServerClient,
  workspaceId: string,
  id: string
): Promise<Expense | null> {
  const { data } = await supabase
    .from("expenses")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return (data as Expense | null) ?? null;
}

export async function createExpense(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const parsed = parseExpenseFields(formData);
  if ("error" in parsed) {
    redirect(`${EXPENSES_PATH}?error=${parsed.error}`);
  }

  const receipt = parseReceiptFile(formData);
  if ("error" in receipt) {
    redirect(`${EXPENSES_PATH}?error=${receipt.error}`);
  }

  // Upload the receipt first so the row can point at it; if the row
  // insert then fails, the object is removed again (no orphans).
  let receiptPath: string | null = null;
  if (receipt.file) {
    try {
      receiptPath = await uploadReceipt(supabase, workspaceId, receipt.file);
    } catch {
      redirect(`${EXPENSES_PATH}?error=receipt-upload-failed`);
    }
  }

  const { data, error } = await supabase
    .from("expenses")
    .insert({
      workspace_id: workspaceId,
      ...parsed.fields,
      receipt_path: receiptPath,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (receiptPath) {
      await supabase.storage.from(RECEIPTS_BUCKET).remove([receiptPath]);
    }
    redirect(`${EXPENSES_PATH}?error=create-failed`);
  }

  revalidatePath(EXPENSES_PATH);
  redirect(expensePath(data.id as string));
}

export async function updateExpense(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(EXPENSES_PATH);
  }

  const existing = await loadExpense(supabase, workspaceId, id);
  if (!existing) {
    redirect(`${EXPENSES_PATH}?error=not-found`);
  }

  const parsed = parseExpenseFields(formData);
  if ("error" in parsed) {
    redirect(`${expensePath(id)}?error=${parsed.error}`);
  }

  const receipt = parseReceiptFile(formData);
  if ("error" in receipt) {
    redirect(`${expensePath(id)}?error=${receipt.error}`);
  }

  const removeReceipt = formData.get("remove_receipt") === "on";
  const oldPath = existing.receipt_path;

  // Work out the final receipt path before touching the database:
  // a fresh upload wins, then an explicit removal, else keep the old.
  let newPath: string | null = null;
  if (receipt.file) {
    try {
      newPath = await uploadReceipt(supabase, workspaceId, receipt.file);
    } catch {
      redirect(`${expensePath(id)}?error=receipt-upload-failed`);
    }
  }
  const finalPath = newPath ?? (removeReceipt ? null : oldPath);

  const { error } = await supabase
    .from("expenses")
    .update({
      ...parsed.fields,
      receipt_path: finalPath,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    // Roll back the fresh upload so it is not orphaned.
    if (newPath) {
      await supabase.storage.from(RECEIPTS_BUCKET).remove([newPath]);
    }
    redirect(`${expensePath(id)}?error=update-failed`);
  }

  // The row now points at the final path — the replaced/removed
  // object can go.
  if (oldPath && oldPath !== finalPath) {
    await supabase.storage.from(RECEIPTS_BUCKET).remove([oldPath]);
  }

  revalidatePath(EXPENSES_PATH);
  revalidatePath(expensePath(id));
  redirect(expensePath(id));
}

export async function deleteExpense(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(EXPENSES_PATH);
  }

  const existing = await loadExpense(supabase, workspaceId, id);
  if (!existing) {
    redirect(`${EXPENSES_PATH}?error=not-found`);
  }

  // Only the person who logged the expense, or an owner / admin /
  // manager, may delete it. Enforced here on the server, not just
  // by hiding the button.
  const canDelete =
    existing.created_by === context.userId ||
    context.role === "owner" ||
    context.role === "admin" ||
    context.role === "manager";
  if (!canDelete) {
    redirect(`${expensePath(id)}?error=forbidden`);
  }

  // Remove the receipt object first so a failed row delete cannot
  // leave a downloadable file without a record.
  if (existing.receipt_path) {
    await supabase.storage
      .from(RECEIPTS_BUCKET)
      .remove([existing.receipt_path]);
  }

  const { error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${expensePath(id)}?error=delete-failed`);
  }

  revalidatePath(EXPENSES_PATH);
  redirect(EXPENSES_PATH);
}
