import { getUnreadNotificationCount } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import DashboardClient, { type DashboardRevenue } from "./dashboard-client";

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
      .select("id, name, company_id, status, due_date")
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

  const [
    activityAuthorsResult,
    activityContactsResult,
    activityDealsResult,
    projectCompaniesResult,
    projectProgressResult,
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
      companyName: project.company_id
        ? (companyNameById.get(project.company_id as string) ?? null)
        : null,
      status: project.status as string,
      dueDate: (project.due_date as string | null) ?? null,
      progress:
        counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0,
    };
  });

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
      notificationCount={notificationCount}
      userEmail={context.email}
      workspaces={workspaces}
      activeWorkspaceId={context.workspace.id}
    />
  );
}
