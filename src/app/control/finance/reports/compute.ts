import { createClient } from "@/lib/supabase/server";
import { computeInvoiceTotals } from "@/lib/control/invoicing";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

// Financial reports (spec Page 9.6). Calculation bases — these are also
// documented on the page itself, as the spec requires:
// - COLLECTED (cash received): payments, bucketed by payments.paid_at.
// - ISSUED (invoiced): invoice totals from invoice_items via
//   computeInvoiceTotals, bucketed by invoices.issue_date; drafts and
//   void invoices are excluded (they were never issued).
// - BALANCES: invoice total minus all payments against that invoice,
//   regardless of date (a receivable is a current-state figure).
// - EXPENSES: expenses.amount_cents bucketed by expenses.expense_date.
// - Currencies are NEVER merged. Headline figures use the currency with
//   the most invoices (then most expenses); other currencies are
//   reported separately so nothing is silently converted.

export type ReportPreset =
  | "this-month"
  | "last-month"
  | "this-quarter"
  | "this-year"
  | "last-12-months";

export const REPORT_PRESETS: { value: ReportPreset; label: string }[] = [
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "this-quarter", label: "This quarter" },
  { value: "this-year", label: "This year" },
  { value: "last-12-months", label: "Last 12 months" },
];

export function isReportPreset(value: string | undefined): value is ReportPreset {
  return REPORT_PRESETS.some((preset) => preset.value === value);
}

export type PeriodMonth = {
  key: string; // YYYY-MM
  label: string; // "December 2026"
  start: string; // YYYY-MM-DD inclusive
  endExclusive: string; // YYYY-MM-DD exclusive
};

export type ReportPeriod = {
  preset: ReportPreset;
  start: string;
  endExclusive: string;
  label: string;
  months: PeriodMonth[];
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Resolve a preset into an absolute [start, endExclusive) date range. */
export function resolvePeriod(preset: ReportPreset, now = new Date()): ReportPeriod {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  let startYear = year;
  let startMonth = month;
  let monthCount = 1;

  if (preset === "last-month") {
    const prev = addMonths(year, month, -1);
    startYear = prev.year;
    startMonth = prev.month;
  } else if (preset === "this-quarter") {
    startMonth = Math.floor((month - 1) / 3) * 3 + 1;
    monthCount = 3;
  } else if (preset === "this-year") {
    startMonth = 1;
    monthCount = 12;
  } else if (preset === "last-12-months") {
    const first = addMonths(year, month, -11);
    startYear = first.year;
    startMonth = first.month;
    monthCount = 12;
  }

  const months: PeriodMonth[] = [];
  for (let i = 0; i < monthCount; i += 1) {
    const t = addMonths(startYear, startMonth, i);
    const next = addMonths(t.year, t.month, 1);
    const key = `${t.year}-${pad(t.month)}`;
    months.push({
      key,
      label: monthLabel(key),
      start: dateKey(t.year, t.month, 1),
      endExclusive: dateKey(next.year, next.month, 1),
    });
  }

  const first = months[0];
  const last = months[months.length - 1];
  const presetLabel =
    REPORT_PRESETS.find((p) => p.value === preset)?.label ?? "This month";

  return {
    preset,
    start: first.start,
    endExclusive: last.endExclusive,
    label:
      monthCount === 1
        ? `${presetLabel} — ${first.label}`
        : `${presetLabel} — ${first.label} to ${last.label}`,
    months,
  };
}

function inRange(date: string, start: string, endExclusive: string): boolean {
  return date >= start && date < endExclusive;
}

function datePart(timestamp: string): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

type InvoiceRow = {
  id: string;
  number: string;
  status: string;
  issue_date: string;
  due_date: string | null;
  tax_rate: number | string;
  currency: string;
  company_id: string | null;
  contact_id: string | null;
  project_id?: string | null;
};

type PaymentRow = {
  invoice_id: string;
  amount_cents: number;
  paid_at: string;
};

type ExpenseRow = {
  amount_cents: number;
  currency: string;
  category: string;
  expense_date: string;
};

export type ClientRevenue = {
  name: string;
  invoiceCount: number;
  collectedCents: number;
  share: number; // 0–100 of headline collected
};

export type ProjectRevenue = {
  projectId: string | null;
  name: string;
  collectedCents: number;
  share: number;
};

export type CategoryExpense = {
  category: string;
  count: number;
  totalCents: number;
  share: number;
};

export type ReceivableRow = {
  id: string;
  number: string;
  clientName: string;
  dueDate: string | null;
  currency: string;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  daysOverdue: number; // 0 when not yet due
};

export type AgingBucket = {
  label: string;
  count: number;
  cents: number;
};

export type MonthlyLine = {
  key: string;
  label: string;
  collectedCents: number;
  expensesCents: number;
  netCents: number;
};

export type FinanceReport = {
  period: ReportPeriod;
  headlineCurrency: string;
  collectedCents: number;
  issuedCents: number;
  expensesCents: number;
  netCents: number;
  otherCollected: { currency: string; cents: number }[];
  otherIssued: { currency: string; cents: number }[];
  otherExpenses: { currency: string; cents: number }[];
  monthly: MonthlyLine[];
  byClient: ClientRevenue[];
  byProject: ProjectRevenue[];
  byCategory: CategoryExpense[];
  receivables: ReceivableRow[];
  receivablesTotalCents: number; // headline currency only
  receivablesOther: { currency: string; cents: number; count: number }[];
  aging: AgingBucket[];
  expensesReady: boolean;
  projectReady: boolean;
  hasAnyData: boolean;
};

const EMPTY_AGING: AgingBucket[] = [
  { label: "Current (not yet due)", count: 0, cents: 0 },
  { label: "1–30 days overdue", count: 0, cents: 0 },
  { label: "31–60 days overdue", count: 0, cents: 0 },
  { label: "60+ days overdue", count: 0, cents: 0 },
];

export async function loadFinanceReport(
  supabase: ServerSupabase,
  workspaceId: string,
  preset: ReportPreset,
): Promise<FinanceReport> {
  const period = resolvePeriod(preset);
  const today = new Date().toISOString().slice(0, 10);

  // Probe whether the Finance migration is live: invoices.project_id and
  // the expenses table arrive together in 20261207004000_finance.sql.
  // The two probes are independent — run them together.
  const [projectProbe, expensesProbe] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, project_id")
      .eq("workspace_id", workspaceId)
      .limit(1),
    supabase
      .from("expenses")
      .select("id")
      .eq("workspace_id", workspaceId)
      .limit(1),
  ]);
  const projectReady = !projectProbe.error;
  const expensesReady = !expensesProbe.error;

  const invoiceColumns =
    "id, number, status, issue_date, due_date, tax_rate, currency, company_id, contact_id" +
    (projectReady ? ", project_id" : "");

  const [invoicesRes, itemsRes, paymentsRes, companiesRes, contactsRes, projectsRes, expensesRes] =
    await Promise.all([
      supabase
        .from("invoices")
        .select(invoiceColumns)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase
        .from("invoice_items")
        .select("invoice_id, quantity, unit_price_cents")
        .eq("workspace_id", workspaceId)
        .limit(5000),
      supabase
        .from("payments")
        .select("invoice_id, amount_cents, paid_at")
        .eq("workspace_id", workspaceId)
        .limit(5000),
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .limit(1000),
      supabase
        .from("contacts")
        .select("id, first_name, last_name")
        .eq("workspace_id", workspaceId)
        .limit(1000),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .limit(1000),
      expensesReady
        ? supabase
            .from("expenses")
            .select("amount_cents, currency, category, expense_date")
            .eq("workspace_id", workspaceId)
            .limit(2000)
        : Promise.resolve({ data: [] as ExpenseRow[], error: null }),
    ]);

  const invoices = (invoicesRes.data ?? []) as unknown as InvoiceRow[];
  const payments = (paymentsRes.data ?? []) as PaymentRow[];
  const expenses = (expensesRes.data ?? []) as ExpenseRow[];

  const companyName = new Map<string, string>();
  for (const row of companiesRes.data ?? []) companyName.set(row.id, row.name);
  const contactName = new Map<string, string>();
  for (const row of contactsRes.data ?? []) {
    contactName.set(
      row.id,
      `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || "Contact",
    );
  }
  const projectName = new Map<string, string>();
  for (const row of projectsRes.data ?? []) projectName.set(row.id, row.name);

  const invoiceById = new Map<string, InvoiceRow>();
  for (const invoice of invoices) invoiceById.set(invoice.id, invoice);

  function clientNameOf(invoice: InvoiceRow): string {
    if (invoice.company_id && companyName.has(invoice.company_id)) {
      return companyName.get(invoice.company_id) as string;
    }
    if (invoice.contact_id && contactName.has(invoice.contact_id)) {
      return contactName.get(invoice.contact_id) as string;
    }
    return "Unassigned";
  }

  // Invoice totals (items + tax) and lifetime paid amounts.
  const itemsByInvoice = new Map<string, { quantity: number; unit_price_cents: number }[]>();
  for (const row of itemsRes.data ?? []) {
    const list = itemsByInvoice.get(row.invoice_id) ?? [];
    list.push({
      quantity: Number(row.quantity),
      unit_price_cents: row.unit_price_cents,
    });
    itemsByInvoice.set(row.invoice_id, list);
  }
  const paidByInvoice = new Map<string, number>();
  for (const payment of payments) {
    paidByInvoice.set(
      payment.invoice_id,
      (paidByInvoice.get(payment.invoice_id) ?? 0) + payment.amount_cents,
    );
  }
  const totalsByInvoice = new Map<string, number>();
  for (const invoice of invoices) {
    totalsByInvoice.set(
      invoice.id,
      computeInvoiceTotals(
        itemsByInvoice.get(invoice.id) ?? [],
        Number(invoice.tax_rate),
        0,
      ).totalCents,
    );
  }

  // Headline currency: most invoices, then most expenses.
  const currencyScore = new Map<string, number>();
  for (const invoice of invoices) {
    currencyScore.set(invoice.currency, (currencyScore.get(invoice.currency) ?? 0) + 2);
  }
  for (const expense of expenses) {
    currencyScore.set(expense.currency, (currencyScore.get(expense.currency) ?? 0) + 1);
  }
  let headlineCurrency = "USD";
  let bestScore = -1;
  for (const [currency, score] of currencyScore) {
    if (score > bestScore) {
      bestScore = score;
      headlineCurrency = currency;
    }
  }

  // ---- Period figures, per currency -------------------------------------
  const collectedByCurrency = new Map<string, number>();
  const paymentsInPeriod: PaymentRow[] = [];
  for (const payment of payments) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (!invoice) continue;
    if (!inRange(datePart(payment.paid_at), period.start, period.endExclusive)) continue;
    paymentsInPeriod.push(payment);
    collectedByCurrency.set(
      invoice.currency,
      (collectedByCurrency.get(invoice.currency) ?? 0) + payment.amount_cents,
    );
  }

  const issuedByCurrency = new Map<string, number>();
  for (const invoice of invoices) {
    if (invoice.status === "draft" || invoice.status === "void") continue;
    if (!inRange(invoice.issue_date, period.start, period.endExclusive)) continue;
    issuedByCurrency.set(
      invoice.currency,
      (issuedByCurrency.get(invoice.currency) ?? 0) +
        (totalsByInvoice.get(invoice.id) ?? 0),
    );
  }

  const expensesByCurrency = new Map<string, number>();
  const expensesInPeriod = expenses.filter((expense) =>
    inRange(expense.expense_date, period.start, period.endExclusive),
  );
  for (const expense of expensesInPeriod) {
    expensesByCurrency.set(
      expense.currency,
      (expensesByCurrency.get(expense.currency) ?? 0) + expense.amount_cents,
    );
  }

  function others(map: Map<string, number>): { currency: string; cents: number }[] {
    return [...map.entries()]
      .filter(([currency, cents]) => currency !== headlineCurrency && cents !== 0)
      .map(([currency, cents]) => ({ currency, cents }))
      .sort((a, b) => b.cents - a.cents);
  }

  const collectedCents = collectedByCurrency.get(headlineCurrency) ?? 0;
  const issuedCents = issuedByCurrency.get(headlineCurrency) ?? 0;
  const expensesCents = expensesByCurrency.get(headlineCurrency) ?? 0;

  // ---- Monthly breakdown (headline currency) -----------------------------
  const monthly: MonthlyLine[] = period.months.map((month) => {
    let collected = 0;
    for (const payment of paymentsInPeriod) {
      const invoice = invoiceById.get(payment.invoice_id);
      if (!invoice || invoice.currency !== headlineCurrency) continue;
      if (inRange(datePart(payment.paid_at), month.start, month.endExclusive)) {
        collected += payment.amount_cents;
      }
    }
    let monthExpenses = 0;
    for (const expense of expensesInPeriod) {
      if (expense.currency !== headlineCurrency) continue;
      if (inRange(expense.expense_date, month.start, month.endExclusive)) {
        monthExpenses += expense.amount_cents;
      }
    }
    return {
      key: month.key,
      label: month.label,
      collectedCents: collected,
      expensesCents: monthExpenses,
      netCents: collected - monthExpenses,
    };
  });

  // ---- Revenue by client (collected in period, headline currency) --------
  const clientAgg = new Map<string, { invoices: Set<string>; cents: number }>();
  for (const payment of paymentsInPeriod) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (!invoice || invoice.currency !== headlineCurrency) continue;
    const name = clientNameOf(invoice);
    const entry = clientAgg.get(name) ?? { invoices: new Set<string>(), cents: 0 };
    entry.invoices.add(invoice.id);
    entry.cents += payment.amount_cents;
    clientAgg.set(name, entry);
  }
  const byClient: ClientRevenue[] = [...clientAgg.entries()]
    .map(([name, entry]) => ({
      name,
      invoiceCount: entry.invoices.size,
      collectedCents: entry.cents,
      share: collectedCents > 0 ? (entry.cents / collectedCents) * 100 : 0,
    }))
    .sort((a, b) => b.collectedCents - a.collectedCents);

  // ---- Revenue by project (collected in period, headline currency) -------
  const projectAgg = new Map<string | null, number>();
  for (const payment of paymentsInPeriod) {
    const invoice = invoiceById.get(payment.invoice_id);
    if (!invoice || invoice.currency !== headlineCurrency) continue;
    const key = projectReady ? (invoice.project_id ?? null) : null;
    projectAgg.set(key, (projectAgg.get(key) ?? 0) + payment.amount_cents);
  }
  const byProject: ProjectRevenue[] = [...projectAgg.entries()]
    .map(([projectId, cents]) => ({
      projectId,
      name:
        projectId && projectName.has(projectId)
          ? (projectName.get(projectId) as string)
          : "No project",
      collectedCents: cents,
      share: collectedCents > 0 ? (cents / collectedCents) * 100 : 0,
    }))
    .sort((a, b) => b.collectedCents - a.collectedCents);

  // ---- Expenses by category (headline currency) ---------------------------
  const categoryAgg = new Map<string, { count: number; cents: number }>();
  for (const expense of expensesInPeriod) {
    if (expense.currency !== headlineCurrency) continue;
    const entry = categoryAgg.get(expense.category) ?? { count: 0, cents: 0 };
    entry.count += 1;
    entry.cents += expense.amount_cents;
    categoryAgg.set(expense.category, entry);
  }
  const byCategory: CategoryExpense[] = [...categoryAgg.entries()]
    .map(([category, entry]) => ({
      category,
      count: entry.count,
      totalCents: entry.cents,
      share: expensesCents > 0 ? (entry.cents / expensesCents) * 100 : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  // ---- Outstanding receivables (current state, all time) ------------------
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const receivables: ReceivableRow[] = [];
  for (const invoice of invoices) {
    if (invoice.status === "draft" || invoice.status === "void") continue;
    const total = totalsByInvoice.get(invoice.id) ?? 0;
    const paid = paidByInvoice.get(invoice.id) ?? 0;
    const balance = total - paid;
    if (balance <= 0) continue;
    let daysOverdue = 0;
    if (invoice.due_date) {
      const diff = Math.floor(
        (todayMs - Date.parse(`${invoice.due_date}T00:00:00Z`)) / 86_400_000,
      );
      daysOverdue = Math.max(diff, 0);
    }
    receivables.push({
      id: invoice.id,
      number: invoice.number,
      clientName: clientNameOf(invoice),
      dueDate: invoice.due_date,
      currency: invoice.currency,
      totalCents: total,
      paidCents: paid,
      balanceCents: balance,
      daysOverdue,
    });
  }
  receivables.sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return b.balanceCents - a.balanceCents;
  });

  const aging: AgingBucket[] = EMPTY_AGING.map((bucket) => ({ ...bucket }));
  let receivablesTotalCents = 0;
  const receivablesOtherMap = new Map<string, { cents: number; count: number }>();
  for (const row of receivables) {
    if (row.currency !== headlineCurrency) {
      const entry = receivablesOtherMap.get(row.currency) ?? { cents: 0, count: 0 };
      entry.cents += row.balanceCents;
      entry.count += 1;
      receivablesOtherMap.set(row.currency, entry);
      continue;
    }
    receivablesTotalCents += row.balanceCents;
    const bucketIndex =
      row.daysOverdue === 0 ? 0 : row.daysOverdue <= 30 ? 1 : row.daysOverdue <= 60 ? 2 : 3;
    aging[bucketIndex].count += 1;
    aging[bucketIndex].cents += row.balanceCents;
  }
  const receivablesOther = [...receivablesOtherMap.entries()]
    .map(([currency, entry]) => ({ currency, cents: entry.cents, count: entry.count }))
    .sort((a, b) => b.cents - a.cents);

  return {
    period,
    headlineCurrency,
    collectedCents,
    issuedCents,
    expensesCents,
    netCents: collectedCents - expensesCents,
    otherCollected: others(collectedByCurrency),
    otherIssued: others(issuedByCurrency),
    otherExpenses: others(expensesByCurrency),
    monthly,
    byClient,
    byProject,
    byCategory,
    receivables,
    receivablesTotalCents,
    receivablesOther,
    aging,
    expensesReady,
    projectReady,
    hasAnyData: invoices.length > 0 || expenses.length > 0,
  };
}
