import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { centsToDollars, formatMoney } from "@/lib/control/invoicing";
import {
  Building2,
  CalendarDays,
  CreditCard,
  Folder,
  Receipt,
  Tag,
  Wallet,
} from "lucide-react";
import styles from "../../../ui/ui.module.css";
import { deleteExpense, updateExpense } from "../actions";
import {
  CATEGORY_SUGGESTIONS,
  CURRENCIES,
  EXPENSES_PATH,
  RECEIPTS_BUCKET,
  categoryBadgeClass,
  formatExpenseDate,
  paymentMethodLabel,
  PAYMENT_METHODS,
  type Expense,
} from "../lib";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-title": "Give the expense a title first.",
  "invalid-amount": "Enter an amount greater than zero.",
  "invalid-date": "Pick a valid expense date.",
  "invalid-payment-method": "Pick a valid payment method.",
  "receipt-too-large": "Receipts can be at most 10 MB.",
  "receipt-type": "Receipts must be an image or a PDF.",
  "receipt-upload-failed":
    "The receipt could not be uploaded. Please try again.",
  "update-failed":
    "Something went wrong saving those changes. Please check the fields and try again.",
  "delete-failed": "That expense could not be deleted. Please try again.",
  forbidden:
    "Only the person who logged this expense, or an owner, admin or manager, can delete it.",
};

export default async function ExpenseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;

  const { data, error } = await supabase
    .from("expenses")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (error) {
    return (
      <div className={styles.page}>
        <div className={styles.docWrap}>
          <Link href={EXPENSES_PATH} className={styles.docBack}>
            ← All expenses
          </Link>
          <h1 className={styles.docTitle}>Expense — not live yet</h1>
          <div className={styles.notice}>
            The expenses table is not live on Supabase yet. Run the finance
            migration (20261207004000_finance.sql) in the Supabase SQL Editor,
            then reload this page.
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    notFound();
  }

  const expense = data as Expense;

  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name", { ascending: true })
    .limit(500);
  const projects = (projectRows ?? []) as { id: string; name: string }[];
  const projectName = expense.project_id
    ? (projects.find((p) => p.id === expense.project_id)?.name ?? null)
    : null;

  let receiptUrl: string | null = null;
  if (expense.receipt_path) {
    const { data: signed } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .createSignedUrl(expense.receipt_path, 60);
    receiptUrl = signed?.signedUrl ?? null;
  }
  const receiptFilename = expense.receipt_path
    ? (expense.receipt_path.split("/").pop() ?? "receipt")
    : null;

  const canDelete =
    expense.created_by === context.userId ||
    context.role === "owner" ||
    context.role === "admin" ||
    context.role === "manager";

  return (
    <div className={styles.page}>
      <div className={styles.docWrap}>
        <Link href={EXPENSES_PATH} className={styles.docBack}>
          ← All expenses
        </Link>
        <div className={styles.docIconSlot}>
          <Receipt size={30} strokeWidth={1.6} />
        </div>
        <h1 className={styles.docTitle}>{expense.title}</h1>
        <p className={styles.docSubtitle}>
          {formatMoney(expense.amount_cents, expense.currency)} ·{" "}
          {formatExpenseDate(expense.expense_date)} ·{" "}
          {paymentMethodLabel(expense.payment_method)}
          {expense.vendor ? ` · ${expense.vendor}` : ""}
        </p>
        <div className={styles.docActions}>
          <span className={categoryBadgeClass(expense.category, styles)}>
            {expense.category}
          </span>
        </div>

        {query.error && (
          <div className={styles.error}>
            {ERROR_MESSAGES[query.error] ??
              "Something went wrong. Please try again."}
          </div>
        )}

        <div className={styles.propList}>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <Wallet size={15} /> Amount
            </span>
            <span className={`${styles.propValue} ${styles.cellStrong}`}>
              {formatMoney(expense.amount_cents, expense.currency)}
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <CalendarDays size={15} /> Date
            </span>
            <span className={styles.propValue}>
              {formatExpenseDate(expense.expense_date)}
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <Tag size={15} /> Category
            </span>
            <span className={styles.propValue}>
              <span className={categoryBadgeClass(expense.category, styles)}>
                {expense.category}
              </span>
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <Building2 size={15} /> Vendor
            </span>
            <span className={styles.propValue}>
              {expense.vendor ?? (
                <span className={styles.propMuted}>Empty</span>
              )}
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <CreditCard size={15} /> Paid via
            </span>
            <span className={styles.propValue}>
              {paymentMethodLabel(expense.payment_method)}
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <Folder size={15} /> Project
            </span>
            <span className={styles.propValue}>
              {expense.project_id ? (
                <Link href={`/control/projects/${expense.project_id}`}>
                  {projectName ?? "Project"}
                </Link>
              ) : (
                <span className={styles.propMuted}>Empty</span>
              )}
            </span>
          </div>
          <div className={styles.propRow}>
            <span className={styles.propLabel}>
              <Receipt size={15} /> Receipt
            </span>
            <span className={styles.propValue}>
              {expense.receipt_path ? (
                receiptUrl ? (
                  <a href={receiptUrl} target="_blank" rel="noreferrer">
                    View receipt
                  </a>
                ) : (
                  "Attached"
                )
              ) : (
                <span className={styles.propMuted}>None</span>
              )}
            </span>
          </div>
        </div>
        {expense.description && (
          <p className={styles.summaryLine} style={{ marginTop: 14 }}>
            {expense.description}
          </p>
        )}

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Edit expense</h2>
          <p className={styles.docSectionHint}>
            Amounts are entered in major units and stored as cents.
          </p>
          <form action={updateExpense} className={styles.form}>
            <input type="hidden" name="id" value={expense.id} />
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-title">
                Title *
              </label>
              <input
                id="exp-title"
                name="title"
                className={styles.input}
                defaultValue={expense.title}
                required
              />
            </div>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-amount">
                  Amount *
                </label>
                <input
                  id="exp-amount"
                  name="amount"
                  className={styles.input}
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={centsToDollars(expense.amount_cents)}
                  required
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-currency">
                  Currency
                </label>
                <select
                  id="exp-currency"
                  name="currency"
                  className={styles.select}
                  defaultValue={expense.currency}
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                  {!CURRENCIES.includes(
                    expense.currency as (typeof CURRENCIES)[number]
                  ) && (
                    <option value={expense.currency}>{expense.currency}</option>
                  )}
                </select>
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-category">
                  Category
                </label>
                <input
                  id="exp-category"
                  name="category"
                  className={styles.input}
                  list="expense-category-suggestions"
                  defaultValue={expense.category}
                />
                <datalist id="expense-category-suggestions">
                  {CATEGORY_SUGGESTIONS.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-date">
                  Date *
                </label>
                <input
                  id="exp-date"
                  name="expense_date"
                  className={styles.input}
                  type="date"
                  defaultValue={expense.expense_date}
                  required
                />
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-vendor">
                  Vendor
                </label>
                <input
                  id="exp-vendor"
                  name="vendor"
                  className={styles.input}
                  defaultValue={expense.vendor ?? ""}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="exp-method">
                  Payment method
                </label>
                <select
                  id="exp-method"
                  name="payment_method"
                  className={styles.select}
                  defaultValue={expense.payment_method}
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method.value} value={method.value}>
                      {method.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-project">
                Project (optional)
              </label>
              <select
                id="exp-project"
                name="project_id"
                className={styles.select}
                defaultValue={expense.project_id ?? ""}
              >
                <option value="">No project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-description">
                Description
              </label>
              <textarea
                id="exp-description"
                name="description"
                className={styles.textarea}
                defaultValue={expense.description ?? ""}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-receipt">
                Receipt
              </label>
              {expense.receipt_path ? (
                <p className={styles.cellMuted} style={{ margin: 0 }}>
                  Current: <span className={styles.mono}>{receiptFilename}</span>
                  {receiptUrl ? (
                    <>
                      {" · "}
                      <a href={receiptUrl} target="_blank" rel="noreferrer">
                        View receipt
                      </a>
                    </>
                  ) : null}
                  {" — upload a new file to replace it."}
                </p>
              ) : (
                <p className={styles.cellMuted} style={{ margin: 0 }}>
                  No receipt attached yet.
                </p>
              )}
              <input
                id="exp-receipt"
                name="receipt"
                className={styles.input}
                type="file"
                accept="image/*,application/pdf"
              />
              {expense.receipt_path && (
                <label className={styles.checkbox}>
                  <input type="checkbox" name="remove_receipt" />
                  Remove the current receipt (ignored if you upload a new one)
                </label>
              )}
            </div>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>
        </section>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Delete this expense</h2>
          {canDelete ? (
            <>
              <p className={styles.docSectionHint}>
                This removes the expense and its receipt permanently. It
                cannot be undone.
              </p>
              <form action={deleteExpense}>
                <input type="hidden" name="id" value={expense.id} />
                <button
                  type="submit"
                  className={`${styles.btnDanger} ${styles.btnSmall}`}
                >
                  Delete expense
                </button>
              </form>
            </>
          ) : (
            <p className={styles.docSectionHint}>
              Only the person who logged this expense, or an owner, admin
              or manager, can delete it.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
