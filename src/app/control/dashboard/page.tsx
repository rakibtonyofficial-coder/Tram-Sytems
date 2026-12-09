import {
  computeInvoiceTotals,
  effectiveInvoiceStatus,
  formatMoney,
} from "@/lib/control/invoicing";
import type { InvoiceStatus } from "@/types/control/invoicing";
import { getUnreadNotificationCount } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import DashboardClient, {
  type DashboardOutstanding,
  type DashboardRevenue,
  type DashboardTodayFollowUp,
  type DashboardTodayTask,
} from "./dashboard-client";

// Authenticated route: it reads the session and workspace data on every
// request, so it cannot be prerendered. Opt out of instant prerendering
// (Next.js Cache Components) instead of wrapping the data access in Suspense.
export const instant = false;

export default async function ControlDashboardPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const roleLabels: Record<string, string> = {
    owner: "Workspace Owner",
    admin: "Administrator",
    manager: "Manager",
    member: "Team Member",
    client: "Client",
  };

  // Everything on this page is independent once the workspace context is
  // known, so it all runs in ONE parallel wave: the profile display
  // name, the CRM stat queries, the unread notification badge and the
  // membership list behind the profile-menu workspace switcher.
  // Real CRM counts for the overview metrics. If the CRM migration has
  // not been run yet these queries fail softly and the dashboard shows
  // zeroes instead of breaking.
  const workspaceId = context.workspace.id;

  // Date boundaries for the home sections, computed once so the row
  // queries and the count queries agree with each other.
  const todayStr = new Date().toISOString().slice(0, 10);
  const nowLocal = new Date();
  const startToday = new Date(
    nowLocal.getFullYear(),
    nowLocal.getMonth(),
    nowLocal.getDate(),
  );
  const startTomorrow = new Date(startToday.getTime() + 24 * 60 * 60 * 1000);
  const daysSinceMonday = (nowLocal.getUTCDay() + 6) % 7;
  const weekStart = new Date(
    Date.UTC(
      nowLocal.getUTCFullYear(),
      nowLocal.getUTCMonth(),
      nowLocal.getUTCDate() - daysSinceMonday,
    ),
  ).toISOString();

  const [
    profileResult,
    contactsResult,
    pipelineResult,
    companiesResult,
    activitiesResult,
    notificationCount,
    membershipResult,
    revenueResult,
    recentActivitiesResult,
    activeProjectsResult,
    focusRemainingResult,
    focusCompletedResult,
    todayTasksResult,
    followUpsResult,
    openInvoicesResult,
    newLeadsResult,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", context.userId)
      .maybeSingle(),
    supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .in("lifecycle_stage", ["lead", "prospect"]),
    supabase.rpc("get_dashboard_pipeline", {
      p_workspace_id: workspaceId,
    }),
    supabase
      .from("companies")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("activities")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    getUnreadNotificationCount(supabase, context.userId),
    supabase
      .from("workspace_members")
      .select("workspace_id, role")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true }),
    // Aggregate revenue inside Postgres. The previous implementation
    // transferred up to 10,000 payment + invoice rows to Node and joined
    // them in memory on every dashboard request.
    supabase.rpc("get_dashboard_revenue", {
      p_workspace_id: workspaceId,
    }),
    // Recent activity card: the latest few activity rows; author and
    // linked-entity names are resolved in a second small wave below.
    supabase
      .from("activities")
      .select(
        "id, activity_type, title, description, created_at, created_by, contact_id, deal_id",
      )
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(6),
    // Active projects card: anything not finished or cancelled,
    // soonest deadline first (projects without a due date last).
    supabase
      .from("projects")
      .select("id, name, icon, company_id, status, due_date")
      .eq("workspace_id", workspaceId)
      .not("status", "in", '("completed","cancelled")')
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(4),
    // Today's focus card: my open tasks due today or overdue.
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("assigned_to", context.userId)
      .not("status", "in", '("done","cancelled")')
      .not("due_date", "is", null)
      .lte("due_date", new Date().toISOString().slice(0, 10)),
    // Today's focus card: my tasks completed since UTC midnight
    // (completed_at is maintained by the tasks trigger).
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("assigned_to", context.userId)
      .eq("status", "done")
      .gte(
        "completed_at",
        `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
      ),
    // Today section: the actual rows behind the focus count above —
    // same predicate, soonest due first, capped for the home list.
    supabase
      .from("tasks")
      .select("id, title, status, due_date, project_id")
      .eq("workspace_id", workspaceId)
      .eq("assigned_to", context.userId)
      .not("status", "in", '("done","cancelled")')
      .not("due_date", "is", null)
      .lte("due_date", todayStr)
      .order("due_date", { ascending: true })
      .limit(8),
    // Today section: follow-ups due today or overdue — same shape the
    // Follow-ups page uses (open, has a due time, not a note or a form
    // submission), due before tomorrow. The exact count rides along so
    // the greeting can say how many are waiting in total.
    supabase
      .from("activities")
      .select(
        "id, activity_type, title, due_at, contact_id, company_id, deal_id",
        { count: "exact" },
      )
      .eq("workspace_id", workspaceId)
      .not("due_at", "is", null)
      .is("completed_at", null)
      .not("activity_type", "in", "(note,form_submission)")
      .lt("due_at", startTomorrow.toISOString())
      .order("due_at", { ascending: true })
      .limit(6),
    // Money section: invoices still waiting to be paid. Candidates
    // are every issued invoice (not draft, not void); which of them
    // are truly still waiting is decided in the second wave by the
    // effective status derived from their money — a stored 'paid'
    // flag with a balance left still counts as waiting, exactly
    // like the Finance overview. Balances are computed from items
    // and payments, the same way Finance computes them.
    supabase
      .from("invoices")
      .select("id, currency, tax_rate, status, due_date")
      .eq("workspace_id", workspaceId)
      .not("status", "in", "(draft,void)")
      .limit(500),
    // New leads this week: one cheap head count, Monday 00:00 UTC.
    supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .in("lifecycle_stage", ["lead", "prospect"])
      .gte("created_at", weekStart),
  ]);

  const profile = profileResult.data;

  const userName =
    profile?.full_name?.trim() ||
    context.email?.split("@")[0] ||
    "Workspace member";

  const pipeline = (pipelineResult.data as unknown as {
    openDeals?: number;
    pipelineValue?: number;
    pipelineCurrency?: string;
  } | null) ?? {};

  const stats = {
    activeLeads: contactsResult.count ?? 0,
    openDeals: pipeline.openDeals ?? 0,
    pipelineValue: Number(pipeline.pipelineValue ?? 0),
    pipelineCurrency: pipeline.pipelineCurrency ?? "BDT",
    companies: companiesResult.count ?? 0,
    activities: activitiesResult.count ?? 0,
  };

  const revenue = (revenueResult.data as DashboardRevenue | null) ?? {
    currency: "EUR",
    totalAllTime: 0,
    monthly: [],
    daily: [],
    last30: 0,
    prev30: 0,
    last7: 0,
    prev7: 0,
  };

  // ---- Recent activity (names resolved in one small parallel wave) ---
  const activityRows = recentActivitiesResult.data ?? [];
  const activeProjectRows = activeProjectsResult.data ?? [];

  const activityAuthorIds = [
    ...new Set(
      activityRows
        .map((row) => row.created_by as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const activityContactIds = [
    ...new Set(
      activityRows
        .map((row) => row.contact_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const activityDealIds = [
    ...new Set(
      activityRows
        .map((row) => row.deal_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const projectCompanyIds = [
    ...new Set(
      activeProjectRows
        .map((row) => row.company_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const activeProjectIds = activeProjectRows.map((row) => row.id as string);

  const todayTaskRows = todayTasksResult.data ?? [];
  const todayTaskProjectIds = [
    ...new Set(
      todayTaskRows
        .map((row) => row.project_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const followUpRows = followUpsResult.data ?? [];
  const followUpContactIds = [
    ...new Set(
      followUpRows
        .map((row) => row.contact_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const followUpCompanyIds = [
    ...new Set(
      followUpRows
        .map((row) => row.company_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const followUpDealIds = [
    ...new Set(
      followUpRows
        .map((row) => row.deal_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const openInvoiceRows = openInvoicesResult.data ?? [];
  const openInvoiceIds = openInvoiceRows.map((row) => row.id as string);

  const [
    activityAuthorsResult,
    activityContactsResult,
    activityDealsResult,
    projectCompaniesResult,
    projectProgressResult,
    taskProjectsResult,
    followUpContactsResult,
    followUpCompaniesResult,
    followUpDealsResult,
    invoiceItemsResult,
    invoicePaymentsResult,
  ] = await Promise.all([
    activityAuthorIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", activityAuthorIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    activityContactIds.length > 0
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .in("id", activityContactIds)
      : Promise.resolve({
          data: [] as { id: string; first_name: string; last_name: string | null }[],
        }),
    activityDealIds.length > 0
      ? supabase.from("deals").select("id, title").in("id", activityDealIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    projectCompanyIds.length > 0
      ? supabase
          .from("companies")
          .select("id, name")
          .in("id", projectCompanyIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    activeProjectIds.length > 0
      ? supabase.rpc("get_dashboard_project_progress", {
          p_workspace_id: workspaceId,
          p_project_ids: activeProjectIds,
        })
      : Promise.resolve({ data: [] }),
    todayTaskProjectIds.length > 0
      ? supabase
          .from("projects")
          .select("id, name")
          .in("id", todayTaskProjectIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    followUpContactIds.length > 0
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .in("id", followUpContactIds)
      : Promise.resolve({
          data: [] as { id: string; first_name: string; last_name: string | null }[],
        }),
    followUpCompanyIds.length > 0
      ? supabase
          .from("companies")
          .select("id, name")
          .in("id", followUpCompanyIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    followUpDealIds.length > 0
      ? supabase.from("deals").select("id, title").in("id", followUpDealIds)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    openInvoiceIds.length > 0
      ? supabase
          .from("invoice_items")
          .select("invoice_id, quantity, unit_price_cents")
          .in("invoice_id", openInvoiceIds)
      : Promise.resolve({
          data: [] as {
            invoice_id: string;
            quantity: number | string;
            unit_price_cents: number;
          }[],
        }),
    openInvoiceIds.length > 0
      ? supabase
          .from("payments")
          .select("invoice_id, amount_cents")
          .in("invoice_id", openInvoiceIds)
      : Promise.resolve({
          data: [] as { invoice_id: string; amount_cents: number }[],
        }),
  ]);

  const authorNameById = new Map<string, string>();
  for (const author of activityAuthorsResult.data ?? []) {
    if (author.full_name) authorNameById.set(author.id, author.full_name);
  }
  const contactNameById = new Map<string, string>();
  for (const contact of activityContactsResult.data ?? []) {
    contactNameById.set(
      contact.id,
      [contact.first_name, contact.last_name].filter(Boolean).join(" "),
    );
  }
  const dealTitleById = new Map<string, string>();
  for (const deal of activityDealsResult.data ?? []) {
    dealTitleById.set(deal.id, deal.title);
  }

  const recentActivity = activityRows.map((row) => ({
    id: row.id as string,
    type: row.activity_type as string,
    title: row.title as string,
    description: (row.description as string | null) ?? null,
    createdAt: row.created_at as string,
    authorName: row.created_by
      ? (authorNameById.get(row.created_by as string) ?? null)
      : null,
    entityName:
      (row.contact_id
        ? contactNameById.get(row.contact_id as string)
        : undefined) ??
      (row.deal_id ? dealTitleById.get(row.deal_id as string) : undefined) ??
      null,
  }));

  // ---- Active projects with real task progress ------------------------
  const companyNameById = new Map<string, string>();
  for (const company of projectCompaniesResult.data ?? []) {
    companyNameById.set(company.id, company.name);
  }

  // Progress counts EVERY task on the project (subtasks included —
  // they are delivery work too); cancelled tasks are excluded from
  // both the done count and the total.
  const progressRows = (projectProgressResult.data as unknown as Array<{
    projectId: string;
    done: number;
    total: number;
  }> | null) ?? [];

  const taskCountsByProject = new Map(
    progressRows.map((row) => [
      row.projectId,
      { done: Number(row.done), total: Number(row.total) },
    ]),
  );

  const activeProjects = activeProjectRows.map((project) => {
    const counts = taskCountsByProject.get(project.id as string) ?? {
      done: 0,
      total: 0,
    };
    return {
      id: project.id as string,
      name: project.name as string,
      icon: (project.icon as string | null) ?? null,
      companyName: project.company_id
        ? (companyNameById.get(project.company_id as string) ?? null)
        : null,
      status: project.status as string,
      dueDate: (project.due_date as string | null) ?? null,
      taskDone: counts.done,
      taskTotal: counts.total,
      progress:
        counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0,
    };
  });

  // ---- Today: my tasks due today or overdue ---------------------------
  const taskProjectNameById = new Map<string, string>();
  for (const project of taskProjectsResult.data ?? []) {
    taskProjectNameById.set(project.id, project.name);
  }

  const todayTasks: DashboardTodayTask[] = todayTaskRows.map((row) => ({
    id: row.id as string,
    title: row.title as string,
    status: row.status as string,
    dueDate: row.due_date as string,
    projectId: (row.project_id as string | null) ?? null,
    projectName: row.project_id
      ? (taskProjectNameById.get(row.project_id as string) ?? null)
      : null,
    overdue: (row.due_date as string) < todayStr,
  }));

  // ---- Today: follow-ups due today or overdue --------------------------
  const followUpContactNameById = new Map<string, string>();
  for (const contact of followUpContactsResult.data ?? []) {
    followUpContactNameById.set(
      contact.id,
      [contact.first_name, contact.last_name].filter(Boolean).join(" "),
    );
  }
  const followUpCompanyNameById = new Map<string, string>();
  for (const company of followUpCompaniesResult.data ?? []) {
    followUpCompanyNameById.set(company.id, company.name);
  }
  const followUpDealTitleById = new Map<string, string>();
  for (const deal of followUpDealsResult.data ?? []) {
    followUpDealTitleById.set(deal.id, deal.title);
  }

  const todayFollowUps: DashboardTodayFollowUp[] = followUpRows.map((row) => ({
    id: row.id as string,
    title: row.title as string,
    type: row.activity_type as string,
    dueAt: row.due_at as string,
    linkedName:
      (row.contact_id
        ? followUpContactNameById.get(row.contact_id as string)
        : undefined) ??
      (row.company_id
        ? followUpCompanyNameById.get(row.company_id as string)
        : undefined) ??
      (row.deal_id
        ? followUpDealTitleById.get(row.deal_id as string)
        : undefined) ??
      null,
    overdue: new Date(row.due_at as string) < startToday,
  }));
  const followUpsDueCount = followUpsResult.count ?? todayFollowUps.length;

  // ---- Money: waiting to be paid ---------------------------------------
  // Same maths as the Finance overview: an invoice's balance is its
  // computed total minus what has actually been paid, grouped per
  // currency and never merged. The headline figure uses the revenue
  // currency when that currency has money outstanding, otherwise the
  // currency with the most outstanding; the rest is listed as a
  // "Plus …" note, exactly like Finance does.
  const itemsByInvoice = new Map<
    string,
    { quantity: number | string; unit_price_cents: number }[]
  >();
  for (const item of invoiceItemsResult.data ?? []) {
    const list = itemsByInvoice.get(item.invoice_id) ?? [];
    list.push({
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
    });
    itemsByInvoice.set(item.invoice_id, list);
  }
  const paidByInvoice = new Map<string, number>();
  for (const payment of invoicePaymentsResult.data ?? []) {
    paidByInvoice.set(
      payment.invoice_id,
      (paidByInvoice.get(payment.invoice_id) ?? 0) + payment.amount_cents,
    );
  }

  const outstandingByCurrency = new Map<string, number>();
  let outstandingInvoiceCount = 0;
  for (const invoice of openInvoiceRows) {
    const totals = computeInvoiceTotals(
      itemsByInvoice.get(invoice.id as string) ?? [],
      Number(invoice.tax_rate),
      paidByInvoice.get(invoice.id as string) ?? 0,
    );
    const derived = effectiveInvoiceStatus(
      invoice.status as InvoiceStatus,
      totals,
      (invoice.due_date as string | null) ?? null,
    );
    if (derived !== "sent" && derived !== "overdue") continue;
    const balance = Math.max(totals.balanceCents, 0);
    if (balance <= 0) continue;
    outstandingInvoiceCount += 1;
    const currency = (invoice.currency as string) || "EUR";
    outstandingByCurrency.set(
      currency,
      (outstandingByCurrency.get(currency) ?? 0) + balance,
    );
  }

  let outstandingCurrency = revenue.currency || "EUR";
  if ((outstandingByCurrency.get(outstandingCurrency) ?? 0) <= 0) {
    let best = 0;
    for (const [currency, amount] of outstandingByCurrency) {
      if (amount > best) {
        best = amount;
        outstandingCurrency = currency;
      }
    }
  }
  const outstandingParts: string[] = [];
  for (const [currency, amount] of outstandingByCurrency) {
    if (currency === outstandingCurrency || amount <= 0) continue;
    outstandingParts.push(`${formatMoney(amount, currency)} in ${currency}`);
  }
  const outstanding: DashboardOutstanding = {
    amountCents: outstandingByCurrency.get(outstandingCurrency) ?? 0,
    currency: outstandingCurrency,
    plusNote:
      outstandingParts.length > 0
        ? `Plus ${outstandingParts.join(" · ")}`
        : null,
    invoiceCount: outstandingInvoiceCount,
  };

  const memberships = membershipResult.data ?? [];

  // The active workspace's name already arrived with the context, so
  // only the user's OTHER workspaces need a fetch — for the common
  // single-workspace user this second wave disappears entirely.
  const workspaceNameById = new Map<string, string>([
    [context.workspace.id, context.workspace.name],
  ]);
  const missingWorkspaceIds = memberships
    .map((membership) => membership.workspace_id as string)
    .filter((workspaceId) => !workspaceNameById.has(workspaceId));

  if (missingWorkspaceIds.length > 0) {
    const { data: workspaceRows } = await supabase
      .from("workspaces")
      .select("id, name")
      .in("id", missingWorkspaceIds);

    for (const workspace of workspaceRows ?? []) {
      workspaceNameById.set(
        workspace.id as string,
        workspace.name as string,
      );
    }
  }

  const workspaces = memberships.map((membership) => ({
    id: membership.workspace_id as string,
    name:
      workspaceNameById.get(membership.workspace_id as string) ??
      "Workspace",
    role: membership.role as string,
  }));

  return (
    <DashboardClient
      workspaceName={context.workspace.name}
      userName={userName}
      userRole={roleLabels[context.role] ?? "Workspace Member"}
      stats={stats}
      revenue={revenue}
      recentActivity={recentActivity}
      activeProjects={activeProjects}
      todaysFocus={{
        completed: focusCompletedResult.count ?? 0,
        remaining: focusRemainingResult.count ?? 0,
      }}
      todayTasks={todayTasks}
      todayFollowUps={todayFollowUps}
      followUpsDueCount={followUpsDueCount}
      outstanding={outstanding}
      newLeadsThisWeek={newLeadsResult.count ?? 0}
      notificationCount={notificationCount}
      userEmail={context.email}
      workspaces={workspaces}
      activeWorkspaceId={context.workspace.id}
    />
  );
}
