import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/control/invoicing";
import styles from "../../ui/ui.module.css";
import { createExpense } from "./actions";
import {
  CATEGORY_SUGGESTIONS,
  CURRENCIES,
  EXPENSES_PATH,
  RECEIPTS_BUCKET,
  categoryBadgeClass,
  currentMonthKey,
  formatExpenseDate,
  paymentMethodLabel,
  PAYMENT_METHODS,
  type Expense,
} from "./lib";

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
  "create-failed":
    "Something went wrong saving that expense. Please check the fields and try again.",
  "not-found": "That expense could not be found in this workspace.",
};

const TABLE_LIMIT = 200;

type SearchParams = {
  error?: string;
  category?: string;
  project?: string;
  month?: string;
  q?: string;
};

function sumByCurrency(rows: Expense[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amount_cents);
  }
  return totals;
}

// The currency with the largest total — money figures are always
// shown per currency and never merged across currencies.
function headlineCurrency(totals: Map<string, number>): string | null {
  let best: string | null = null;
  let bestValue = -1;
  for (const [currency, cents] of totals) {
    if (cents > bestValue) {
      best = currency;
      bestValue = cents;
    }
  }
  return best;
}

function otherCurrenciesHint(
  totals: Map<string, number>,
  headline: string | null
): string | undefined {
  const parts: string[] = [];
  for (const [currency, cents] of totals) {
    if (currency !== headline && cents > 0) {
      parts.push(`${formatMoney(cents, currency)} in ${currency}`);
    }
  }
  return parts.length > 0 ? `Plus ${parts.join(", ")}` : undefined;
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("expenses")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);

  const expenses = (data ?? []) as Expense[];
  const notLive = Boolean(error);

  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name", { ascending: true })
    .limit(500);
  const projects = (projectRows ?? []) as { id: string; name: string }[];
  const projectName = new Map(projects.map((p) => [p.id, p.name]));

  // ---------- Stats (always from the full, unfiltered set) ----------
  const monthKey = currentMonthKey();
  const thisMonth = expenses.filter((row) =>
    row.expense_date.startsWith(monthKey)
  );
  const allTimeTotals = sumByCurrency(expenses);
  const monthTotals = sumByCurrency(thisMonth);
  const headline = headlineCurrency(allTimeTotals);

  let topCategory: { name: string; cents: number } | null = null;
  if (headline) {
    const byCategory = new Map<string, number>();
    for (const row of thisMonth) {
      if (row.currency !== headline) continue;
      byCategory.set(
        row.category,
        (byCategory.get(row.category) ?? 0) + row.amount_cents
      );
    }
    for (const [name, cents] of byCategory) {
      if (!topCategory || cents > topCategory.cents) {
        topCategory = { name, cents };
      }
    }
  }

  // ---------- Category summary (this month, headline currency) ----------
  const categorySummary: { name: string; cents: number; count: number }[] = [];
  if (headline) {
    const grouped = new Map<string, { cents: number; count: number }>();
    for (const row of thisMonth) {
      if (row.currency !== headline) continue;
      const entry = grouped.get(row.category) ?? { cents: 0, count: 0 };
      entry.cents += row.amount_cents;
      entry.count += 1;
      grouped.set(row.category, entry);
    }
    for (const [name, entry] of grouped) {
      categorySummary.push({ name, cents: entry.cents, count: entry.count });
    }
    categorySummary.sort((a, b) => b.cents - a.cents);
  }
  const categoryMax = categorySummary.reduce(
    (max, row) => Math.max(max, row.cents),
    0
  );

  // ---------- Filters ----------
  const categoryFilter = params.category?.trim() ?? "";
  const projectFilter = params.project?.trim() ?? "";
  const monthFilter = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? (params.month as string)
    : "";
  const query = (params.q ?? "").trim().toLowerCase();

  const categories = Array.from(
    new Set(expenses.map((row) => row.category))
  ).sort((a, b) => a.localeCompare(b));

  const filtered = expenses.filter((row) => {
    if (categoryFilter && row.category !== categoryFilter) return false;
    if (projectFilter && row.project_id !== projectFilter) return false;
    if (monthFilter && !row.expense_date.startsWith(monthFilter)) return false;
    if (query) {
      const inTitle = row.title.toLowerCase().includes(query);
      const inVendor = (row.vendor ?? "").toLowerCase().includes(query);
      if (!inTitle && !inVendor) return false;
    }
    return true;
  });
  const visible = filtered.slice(0, TABLE_LIMIT);

  // Signed receipt links for the visible rows (60 seconds, minted at
  // render — same approach as the project files list).
  const receiptUrls = new Map<string, string>();
  await Promise.all(
    visible
      .filter((row) => row.receipt_path)
      .map(async (row) => {
        const { data: signed } = await supabase.storage
          .from(RECEIPTS_BUCKET)
          .createSignedUrl(row.receipt_path as string, 60);
        if (signed?.signedUrl) {
          receiptUrls.set(row.id, signed.signedUrl);
        }
      })
  );

  const hasFilters = Boolean(
    categoryFilter || projectFilter || monthFilter || query
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Finance</p>
          <h1 className={styles.title}>
            Expenses, <em>every taka tracked.</em>
          </h1>
          <p className={styles.subtitle}>
            {expenses.length} expense{expenses.length === 1 ? "" : "s"} logged
            in {context.workspace.name} — what the business spends, where it
            goes, and the receipt to prove it.
          </p>
        </div>
      </header>

      {notLive && (
        <div className={styles.notice}>
          The expenses table is not live on Supabase yet. Run the finance
          migration (20261207004000_finance.sql) in the Supabase SQL Editor,
          then reload this page.
        </div>
      )}
      {params.error && (
        <div className={styles.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}

      <section className={styles.stats}>
        <article className={styles.stat}>
          <p className={styles.statLabel}>This month</p>
          <p className={styles.statValue}>
            {headline
              ? formatMoney(monthTotals.get(headline) ?? 0, headline)
              : "—"}
          </p>
          <p className={styles.statHint}>
            {otherCurrenciesHint(monthTotals, headline) ??
              "Across every category"}
          </p>
        </article>
        <article className={styles.stat}>
          <p className={styles.statLabel}>All time</p>
          <p className={styles.statValue}>
            {headline
              ? formatMoney(allTimeTotals.get(headline) ?? 0, headline)
              : "—"}
          </p>
          <p className={styles.statHint}>
            {otherCurrenciesHint(allTimeTotals, headline) ??
              "Since the first expense"}
          </p>
        </article>
        <article className={styles.stat}>
          <p className={styles.statLabel}>Expenses this month</p>
          <p className={styles.statValue}>{thisMonth.length}</p>
          <p className={styles.statHint}>
            {expenses.length} logged in total
          </p>
        </article>
        <article className={styles.stat}>
          <p className={styles.statLabel}>Top category this month</p>
          <p className={styles.statValue}>
            {topCategory ? topCategory.name : "—"}
          </p>
          <p className={styles.statHint}>
            {topCategory && headline
              ? `${formatMoney(topCategory.cents, headline)} spent`
              : "Nothing logged yet this month"}
          </p>
        </article>
      </section>

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Add an expense</h2>
          <p className={styles.panelHint}>
            Amounts are entered in major units (e.g. 1250.50) and stored as
            cents. Receipts are optional — images or PDF, up to 10 MB.
          </p>
          <form action={createExpense} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-title">
                Title *
              </label>
              <input
                id="exp-title"
                name="title"
                className={styles.input}
                placeholder="e.g. Figma subscription"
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
                  placeholder="0.00"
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
                  defaultValue="BDT"
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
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
                  placeholder="Software & Tools"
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
                  defaultValue={today}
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
                  placeholder="Who was paid?"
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
                  defaultValue="cash"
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
                defaultValue=""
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
                placeholder="Anything worth remembering about this spend?"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="exp-receipt">
                Receipt (optional)
              </label>
              <input
                id="exp-receipt"
                name="receipt"
                className={styles.input}
                type="file"
                accept="image/*,application/pdf"
              />
            </div>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Add expense
              </button>
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Where this month went</h2>
          <p className={styles.panelHint}>
            {headline
              ? `Spending by category in ${headline} for the current month.`
              : "Log an expense and the breakdown will appear here."}
          </p>
          {categorySummary.length === 0 ? (
            <p className={styles.cellMuted}>
              No spending recorded this month yet.
            </p>
          ) : (
            <div>
              {categorySummary.map((row) => (
                <div key={row.name} style={{ marginBottom: 16 }}>
                  <div className={styles.listRow} style={{ padding: "0 0 6px" }}>
                    <span className={styles.cellStrong}>{row.name}</span>
                    <span className={styles.cellMuted}>
                      {formatMoney(row.cents, headline as string)} · {row.count}{" "}
                      expense{row.count === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className={styles.progressTrack}>
                    <div
                      className={styles.progressFill}
                      style={{
                        width: `${categoryMax > 0 ? Math.max(4, Math.round((row.cents / categoryMax) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <form
        method="get"
        action={EXPENSES_PATH}
        className={styles.toolbar}
        style={{ gap: 10 }}
      >
        <input
          name="q"
          className={`${styles.input} ${styles.grow}`}
          placeholder="Search title or vendor…"
          defaultValue={params.q ?? ""}
        />
        <select
          name="category"
          className={styles.select}
          defaultValue={categoryFilter}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
        <select
          name="project"
          className={styles.select}
          defaultValue={projectFilter}
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <input
          name="month"
          className={styles.input}
          type="month"
          defaultValue={monthFilter}
          aria-label="Month"
        />
        <button type="submit" className={styles.btnGhost}>
          Filter
        </button>
        {hasFilters && (
          <Link href={EXPENSES_PATH} className={styles.btnGhost}>
            Clear
          </Link>
        )}
      </form>

      {expenses.length === 0 && !notLive ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No expenses yet</p>
          <p className={styles.emptyText}>
            Log the first one with the form above — subscriptions, ads,
            contractors, the lot — and Brand You Brain will keep the running
            total for you.
          </p>
        </div>
      ) : (
        <section className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Title</th>
                <th>Category</th>
                <th>Vendor</th>
                <th>Project</th>
                <th>Paid via</th>
                <th>Receipt</th>
                <th style={{ textAlign: "right" }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td className={styles.cellMuted}>
                    {formatExpenseDate(row.expense_date)}
                  </td>
                  <td>
                    <Link href={`${EXPENSES_PATH}/${row.id}`}>
                      {row.title}
                    </Link>
                    {row.description && (
                      <div className={styles.cellMuted}>{row.description}</div>
                    )}
                  </td>
                  <td>
                    <span className={categoryBadgeClass(row.category, styles)}>
                      {row.category}
                    </span>
                  </td>
                  <td>{row.vendor ?? <span className={styles.cellMuted}>—</span>}</td>
                  <td>
                    {row.project_id ? (
                      <Link href={`/control/projects/${row.project_id}`}>
                        {projectName.get(row.project_id) ?? "Project"}
                      </Link>
                    ) : (
                      <span className={styles.cellMuted}>—</span>
                    )}
                  </td>
                  <td className={styles.cellMuted}>
                    {paymentMethodLabel(row.payment_method)}
                  </td>
                  <td>
                    {row.receipt_path ? (
                      receiptUrls.get(row.id) ? (
                        <a
                          href={receiptUrls.get(row.id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View
                        </a>
                      ) : (
                        <span className={styles.cellMuted}>Attached</span>
                      )
                    ) : (
                      <span className={styles.cellMuted}>—</span>
                    )}
                  </td>
                  <td
                    className={styles.cellStrong}
                    style={{ textAlign: "right", whiteSpace: "nowrap" }}
                  >
                    {formatMoney(row.amount_cents, row.currency)}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={8} className={styles.cellMuted}>
                    No expenses match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filtered.length > TABLE_LIMIT && (
            <p className={styles.panelHint} style={{ padding: "12px 18px 0" }}>
              Showing the {TABLE_LIMIT} most recent of {filtered.length}{" "}
              matching expenses.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
