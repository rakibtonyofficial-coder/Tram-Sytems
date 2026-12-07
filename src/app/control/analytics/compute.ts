import { createClient } from "@/lib/supabase/server";
import { computeInvoiceTotals } from "@/lib/control/invoicing";
import {
  loadFinanceReport,
  resolvePeriod,
  type ReportPreset,
} from "../finance/reports/compute";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

// Analytics overview (spec Page 10.1). Every figure comes from existing
// tables — no analytics-specific storage. Calculation bases (also
// documented on the page itself):
// - PERIOD: a [start, end) date range resolved from the preset, the
//   same resolver the Finance reports use.
// - WON / LOST DEALS: Brand You Brain keeps deals.status in sync with the
//   Won/Lost pipeline stage, so a deal counts as won when its status is
//   'won' OR its stage is named "Won" (likewise lost). There is no
//   separate close timestamp, so "decided in period" means the deal's
//   updated_at falls in the period — the same proxy Forecasting uses,
//   disclosed on the page.
// - SALES CYCLE: for won deals decided in period, updated_at minus
//   created_at, in days (same proxy).
// - DEAL VALUE: deals.value is stored in MAJOR units (e.g. ৳), never
//   cents. Invoice/payment money is integer cents. The two are never
//   mixed, and currencies are never merged — each section picks a
//   headline currency and lists the rest separately.
// - TASKS: top-level tasks only (parent_id is null), matching the Team
//   Tasks page. completed_at is maintained by a database trigger when
//   a task enters 'done', so it is a real timestamp, not a proxy; it
//   falls back to updated_at only if missing.
// - TIME LOGGED: time_entries.minutes summed by logged_on date;
//   running timers (minutes NULL) are excluded.
// - PROJECT COMPLETION TIMING uses updated_at (projects store no
//   completed_at) — disclosed on the page.
// - FINANCE figures reuse the Finance reports engine verbatim
//   (collected = payments by paid_at; balances = total − payments).

export type AnalyticsPreset =
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_year"
  | "last_12_months";

export const ANALYTICS_PRESETS: { value: AnalyticsPreset; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
  { value: "last_12_months", label: "Last 12 months" },
];

export function isAnalyticsPreset(
  value: string | undefined,
): value is AnalyticsPreset {
  return ANALYTICS_PRESETS.some((preset) => preset.value === value);
}

const FINANCE_PRESET: Record<AnalyticsPreset, ReportPreset> = {
  this_month: "this-month",
  last_month: "last-month",
  this_quarter: "this-quarter",
  this_year: "this-year",
  last_12_months: "last-12-months",
};

function inRange(date: string, start: string, endExclusive: string): boolean {
  return date >= start && date < endExclusive;
}

function datePart(timestamp: string): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

type ContactRow = {
  id: string;
  lifecycle_stage: string;
  created_at: string;
};

type CompanyRow = {
  id: string;
  created_at: string;
};

type DealRow = {
  id: string;
  value: number | string;
  currency: string;
  status: string;
  stage_id: string;
  contact_id: string | null;
  company_id: string | null;
  created_at: string;
  updated_at: string;
};

type ProjectRow = {
  id: string;
  name: string;
  status: string;
  due_date: string | null;
  updated_at: string;
  budget?: number | string | null;
  currency?: string;
};

type TaskRow = {
  id: string;
  status: string;
  assigned_to: string | null;
  due_date: string | null;
  completed_at: string | null;
  updated_at: string;
};

type TimeEntryRow = {
  minutes: number | null;
  logged_on: string;
  user_id: string;
};

type InvoiceRow = {
  id: string;
  status: string;
  tax_rate: number | string;
  currency: string;
  project_id?: string | null;
};

export type CurrencyTotal = { currency: string; total: number };

export type MemberLine = {
  userId: string | null; // null = Unassigned
  name: string;
  completedInPeriod: number;
  open: number;
  overdue: number;
  minutesInPeriod: number;
};

export type AnalyticsOverview = {
  periodLabel: string;
  // Sales
  newLeads: number;
  newContacts: number;
  dealsCreated: number;
  dealsWon: number;
  dealsLost: number;
  winRate: number | null; // percent; null when nothing was decided
  openDealCount: number;
  openPipelineHeadline: CurrencyTotal | null; // major units
  openPipelineOthers: CurrencyTotal[]; // major units
  avgSalesCycleDays: number | null;
  // Clients
  newCompanies: number;
  newClientsWon: number;
  topClients: { name: string; collectedCents: number; share: number }[];
  financeHeadlineCurrency: string;
  outstandingHeadlineCents: number;
  outstandingOthers: { currency: string; cents: number; count: number }[];
  // Projects
  activeProjects: number;
  projectStatusBreakdown: { status: string; count: number }[];
  projectsCompletedInPeriod: number;
  overdueProjects: number;
  completionRate: number | null; // percent; null when nothing finished
  budgetReady: boolean;
  budgetProjectCount: number; // projects with a budget > 0
  budgetLinkedCount: number; // …of those, with at least one issued linked invoice
  budgetAvgUtilization: number | null; // percent across linked projects
  budgetOverCount: number; // linked projects invoiced beyond budget
  // Team
  tasksCompletedInPeriod: number;
  overdueTasks: number;
  minutesLoggedInPeriod: number;
  memberLines: MemberLine[];
  // Finance (from the Finance reports engine)
  collectedCents: number;
  expensesCents: number;
  netCents: number;
  collectedOthers: { currency: string; cents: number }[];
  expensesOthers: { currency: string; cents: number }[];
};

const ACTIVE_PROJECT_STATUSES = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
];

const PROJECT_STATUS_ORDER = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];

export async function loadAnalyticsOverview(
  supabase: ServerSupabase,
  workspaceId: string,
  preset: AnalyticsPreset,
): Promise<AnalyticsOverview> {
  const period = resolvePeriod(FINANCE_PRESET[preset]);
  const { start, endExclusive } = period;
  const today = new Date().toISOString().slice(0, 10);

  // Finance figures (collected, expenses, top clients, receivables) come
  // from the Finance reports engine so both pages always agree. The
  // finance load and the two migration probes are independent of each
  // other — run them together; the batch below still waits for the
  // probes because its column lists depend on them.
  // Projects gained budget/currency in the Projects Depth migration and
  // invoices gained project_id in the Finance migration — probe so the
  // page still works if either has not run.
  const [finance, projectProbe, invoiceProbe] = await Promise.all([
    loadFinanceReport(supabase, workspaceId, FINANCE_PRESET[preset]),
    supabase
      .from("projects")
      .select("id, budget")
      .eq("workspace_id", workspaceId)
      .limit(1),
    supabase
      .from("invoices")
      .select("id, project_id")
      .eq("workspace_id", workspaceId)
      .limit(1),
  ]);
  const budgetReady = !projectProbe.error;
  const projectLinkReady = !invoiceProbe.error;

  const projectColumns =
    "id, name, status, due_date, updated_at" +
    (budgetReady ? ", budget, currency" : "");
  const invoiceColumns =
    "id, status, tax_rate, currency" + (projectLinkReady ? ", project_id" : "");

  const [
    contactsRes,
    companiesRes,
    dealsRes,
    stagesRes,
    projectsRes,
    tasksRes,
    timeRes,
    membersRes,
    invoicesRes,
    itemsRes,
  ] = await Promise.all([
    supabase
      .from("contacts")
      .select("id, lifecycle_stage, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(2000),
    supabase
      .from("companies")
      .select("id, created_at")
      .eq("workspace_id", workspaceId)
      .limit(1000),
    supabase
      .from("deals")
      .select(
        "id, value, currency, status, stage_id, contact_id, company_id, created_at, updated_at",
      )
      .eq("workspace_id", workspaceId)
      .limit(2000),
    supabase
      .from("pipeline_stages")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .limit(200),
    supabase
      .from("projects")
      .select(projectColumns)
      .eq("workspace_id", workspaceId)
      .limit(1000),
    supabase
      .from("tasks")
      .select("id, status, assigned_to, due_date, completed_at, updated_at")
      .eq("workspace_id", workspaceId)
      .is("parent_id", null)
      .limit(2000),
    supabase
      .from("time_entries")
      .select("minutes, logged_on, user_id")
      .eq("workspace_id", workspaceId)
      .limit(5000),
    supabase
      .from("workspace_members")
      .select("user_id, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(200),
    projectLinkReady
      ? supabase
          .from("invoices")
          .select(invoiceColumns)
          .eq("workspace_id", workspaceId)
          .limit(1000)
      : Promise.resolve({ data: [] as unknown[], error: null }),
    projectLinkReady
      ? supabase
          .from("invoice_items")
          .select("invoice_id, quantity, unit_price_cents")
          .eq("workspace_id", workspaceId)
          .limit(5000)
      : Promise.resolve({
          data: [] as { invoice_id: string; quantity: number; unit_price_cents: number }[],
          error: null,
        }),
  ]);

  const contacts = (contactsRes.data ?? []) as ContactRow[];
  const companies = (companiesRes.data ?? []) as CompanyRow[];
  const deals = (dealsRes.data ?? []) as DealRow[];
  const projects = (projectsRes.data ?? []) as unknown as ProjectRow[];
  const tasks = (tasksRes.data ?? []) as TaskRow[];
  const timeEntries = (timeRes.data ?? []) as TimeEntryRow[];

  const stageName = new Map<string, string>();
  for (const stage of stagesRes.data ?? []) stageName.set(stage.id, stage.name);

  const inPeriod = (timestamp: string) =>
    inRange(datePart(timestamp), start, endExclusive);

  // ---- Sales -------------------------------------------------------------
  const newContacts = contacts.filter((c) => inPeriod(c.created_at)).length;
  const newLeads = contacts.filter(
    (c) => c.lifecycle_stage === "lead" && inPeriod(c.created_at),
  ).length;
  const dealsCreated = deals.filter((d) => inPeriod(d.created_at)).length;

  const isWon = (deal: DealRow) =>
    deal.status === "won" ||
    (stageName.get(deal.stage_id) ?? "").trim().toLowerCase() === "won";
  const isLost = (deal: DealRow) =>
    deal.status === "lost" ||
    (stageName.get(deal.stage_id) ?? "").trim().toLowerCase() === "lost";

  const wonInPeriod = deals.filter((d) => isWon(d) && inPeriod(d.updated_at));
  const lostInPeriod = deals.filter((d) => isLost(d) && inPeriod(d.updated_at));
  const dealsWon = wonInPeriod.length;
  const dealsLost = lostInPeriod.length;
  const decided = dealsWon + dealsLost;
  const winRate = decided > 0 ? (dealsWon / decided) * 100 : null;

  const cycleDays = wonInPeriod.map(
    (d) =>
      (Date.parse(d.updated_at) - Date.parse(d.created_at)) / 86_400_000,
  );
  const avgSalesCycleDays =
    cycleDays.length > 0
      ? cycleDays.reduce((sum, days) => sum + days, 0) / cycleDays.length
      : null;

  const openDeals = deals.filter((d) => !isWon(d) && !isLost(d));
  const openByCurrency = new Map<string, { count: number; total: number }>();
  for (const deal of openDeals) {
    const entry = openByCurrency.get(deal.currency) ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total += Number(deal.value) || 0;
    openByCurrency.set(deal.currency, entry);
  }
  const openCurrencies = [...openByCurrency.entries()]
    .map(([currency, entry]) => ({
      currency,
      total: entry.total,
      count: entry.count,
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total);
  const openPipelineHeadline = openCurrencies[0]
    ? { currency: openCurrencies[0].currency, total: openCurrencies[0].total }
    : null;
  const openPipelineOthers = openCurrencies
    .slice(1)
    .map(({ currency, total }) => ({ currency, total }));

  // ---- Clients -------------------------------------------------------------
  const newCompanies = companies.filter((c) => inPeriod(c.created_at)).length;
  const clientKeys = new Set<string>();
  for (const deal of wonInPeriod) {
    if (deal.company_id) clientKeys.add(`company:${deal.company_id}`);
    else if (deal.contact_id) clientKeys.add(`contact:${deal.contact_id}`);
  }
  const newClientsWon = clientKeys.size;

  // ---- Projects --------------------------------------------------------------
  const statusCounts = new Map<string, number>();
  for (const project of projects) {
    statusCounts.set(project.status, (statusCounts.get(project.status) ?? 0) + 1);
  }
  const projectStatusBreakdown = PROJECT_STATUS_ORDER.filter(
    (status) => (statusCounts.get(status) ?? 0) > 0,
  ).map((status) => ({ status, count: statusCounts.get(status) ?? 0 }));
  const activeProjects = ACTIVE_PROJECT_STATUSES.reduce(
    (sum, status) => sum + (statusCounts.get(status) ?? 0),
    0,
  );
  const projectsCompletedInPeriod = projects.filter(
    (p) => p.status === "completed" && inPeriod(p.updated_at),
  ).length;
  const projectsCancelledInPeriod = projects.filter(
    (p) => p.status === "cancelled" && inPeriod(p.updated_at),
  ).length;
  const finishedInPeriod = projectsCompletedInPeriod + projectsCancelledInPeriod;
  const completionRate =
    finishedInPeriod > 0
      ? (projectsCompletedInPeriod / finishedInPeriod) * 100
      : null;
  const overdueProjects = projects.filter(
    (p) =>
      p.due_date !== null &&
      p.due_date < today &&
      !["completed", "cancelled", "archived"].includes(p.status),
  ).length;

  // Budget utilization: issued invoice totals linked to each project,
  // in the project's own currency, against its budget (major units).
  const itemsByInvoice = new Map<
    string,
    { quantity: number; unit_price_cents: number }[]
  >();
  for (const row of itemsRes.data ?? []) {
    const item = row as {
      invoice_id: string;
      quantity: number;
      unit_price_cents: number;
    };
    const list = itemsByInvoice.get(item.invoice_id) ?? [];
    list.push({
      quantity: Number(item.quantity),
      unit_price_cents: item.unit_price_cents,
    });
    itemsByInvoice.set(item.invoice_id, list);
  }
  const invoicedByProject = new Map<string, Map<string, number>>(); // project -> currency -> cents
  for (const row of invoicesRes.data ?? []) {
    const invoice = row as unknown as InvoiceRow;
    if (!invoice.project_id) continue;
    if (invoice.status === "draft" || invoice.status === "void") continue;
    const total = computeInvoiceTotals(
      itemsByInvoice.get(invoice.id) ?? [],
      Number(invoice.tax_rate),
      0,
    ).totalCents;
    const byCurrency =
      invoicedByProject.get(invoice.project_id) ?? new Map<string, number>();
    byCurrency.set(
      invoice.currency,
      (byCurrency.get(invoice.currency) ?? 0) + total,
    );
    invoicedByProject.set(invoice.project_id, byCurrency);
  }

  const budgeted = projects.filter(
    (p) => p.budget != null && Number(p.budget) > 0,
  );
  let budgetLinkedCount = 0;
  let budgetOverCount = 0;
  let utilizationSum = 0;
  for (const project of budgeted) {
    const currency = project.currency ?? "BDT";
    const invoicedCents =
      invoicedByProject.get(project.id)?.get(currency) ?? 0;
    const hasLinked = (invoicedByProject.get(project.id)?.size ?? 0) > 0;
    if (!hasLinked) continue;
    budgetLinkedCount += 1;
    const utilization = invoicedCents / 100 / Number(project.budget);
    utilizationSum += utilization;
    if (utilization > 1) budgetOverCount += 1;
  }
  const budgetAvgUtilization =
    budgetLinkedCount > 0 ? (utilizationSum / budgetLinkedCount) * 100 : null;

  // ---- Team ------------------------------------------------------------------
  const completedAt = (task: TaskRow) => task.completed_at ?? task.updated_at;
  const tasksCompleted = tasks.filter(
    (t) => t.status === "done" && inPeriod(completedAt(t)),
  );
  const overdueTasks = tasks.filter(
    (t) =>
      t.due_date !== null &&
      t.due_date < today &&
      t.status !== "done" &&
      t.status !== "cancelled",
  ).length;

  const entriesInPeriod = timeEntries.filter(
    (e) => e.minutes != null && inRange(e.logged_on, start, endExclusive),
  );
  const minutesLoggedInPeriod = entriesInPeriod.reduce(
    (sum, e) => sum + (e.minutes ?? 0),
    0,
  );

  const memberIds = (membersRes.data ?? []).map(
    (row) => row.user_id as string,
  );
  const profileIds = new Set<string>(memberIds);
  for (const task of tasks) if (task.assigned_to) profileIds.add(task.assigned_to);
  for (const entry of timeEntries) profileIds.add(entry.user_id);
  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", [...profileIds]);
  const nameById = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    if (profile.full_name) nameById.set(profile.id, profile.full_name);
  }

  function memberLine(userId: string | null, name: string): MemberLine {
    const assigned = tasks.filter((t) => t.assigned_to === userId);
    return {
      userId,
      name,
      completedInPeriod: assigned.filter(
        (t) => t.status === "done" && inPeriod(completedAt(t)),
      ).length,
      open: assigned.filter(
        (t) => t.status !== "done" && t.status !== "cancelled",
      ).length,
      overdue: assigned.filter(
        (t) =>
          t.due_date !== null &&
          t.due_date < today &&
          t.status !== "done" &&
          t.status !== "cancelled",
      ).length,
      minutesInPeriod: entriesInPeriod
        .filter((e) => e.user_id === userId)
        .reduce((sum, e) => sum + (e.minutes ?? 0), 0),
    };
  }

  const memberLines: MemberLine[] = memberIds.map((userId) =>
    memberLine(userId, nameById.get(userId) ?? "Team member"),
  );
  const unassigned = memberLine(null, "Unassigned");
  if (
    unassigned.completedInPeriod > 0 ||
    unassigned.open > 0 ||
    unassigned.overdue > 0
  ) {
    memberLines.push(unassigned);
  }

  return {
    periodLabel: period.label,
    newLeads,
    newContacts,
    dealsCreated,
    dealsWon,
    dealsLost,
    winRate,
    openDealCount: openDeals.length,
    openPipelineHeadline,
    openPipelineOthers,
    avgSalesCycleDays,
    newCompanies,
    newClientsWon,
    topClients: finance.byClient.slice(0, 5).map((row) => ({
      name: row.name,
      collectedCents: row.collectedCents,
      share: row.share,
    })),
    financeHeadlineCurrency: finance.headlineCurrency,
    outstandingHeadlineCents: finance.receivablesTotalCents,
    outstandingOthers: finance.receivablesOther,
    activeProjects,
    projectStatusBreakdown,
    projectsCompletedInPeriod,
    overdueProjects,
    completionRate,
    budgetReady: budgetReady && projectLinkReady,
    budgetProjectCount: budgeted.length,
    budgetLinkedCount,
    budgetAvgUtilization,
    budgetOverCount,
    tasksCompletedInPeriod: tasksCompleted.length,
    overdueTasks,
    minutesLoggedInPeriod,
    memberLines,
    collectedCents: finance.collectedCents,
    expensesCents: finance.expensesCents,
    netCents: finance.netCents,
    collectedOthers: finance.otherCollected,
    expensesOthers: finance.otherExpenses,
  };
}
