import { getUnreadNotificationCount } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import DashboardClient from "./dashboard-client";

// Authenticated route: it reads the session and workspace data on every
// request, so it cannot be prerendered. Opt out of instant prerendering
// (Next.js Cache Components) instead of wrapping the data access in Suspense.
export const instant = false;

export default async function ControlDashboardPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();

  const userName =
    profile?.full_name?.trim() ||
    context.email?.split("@")[0] ||
    "Workspace member";

  const roleLabels: Record<string, string> = {
    owner: "Workspace Owner",
    admin: "Administrator",
    manager: "Manager",
    member: "Team Member",
    client: "Client",
  };

  // Real CRM counts for the overview metrics. If the CRM migration has not
  // been run yet these queries fail softly and the dashboard shows zeroes
  // instead of breaking.
  const workspaceId = context.workspace.id;
  const [contactsResult, dealsResult, companiesResult, activitiesResult] =
    await Promise.all([
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .in("lifecycle_stage", ["lead", "prospect"]),
      supabase
        .from("deals")
        .select("value, currency")
        .eq("workspace_id", workspaceId)
        .eq("status", "open"),
      supabase
        .from("companies")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("activities")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
    ]);

  const openDeals = dealsResult.data ?? [];
  const stats = {
    activeLeads: contactsResult.count ?? 0,
    openDeals: openDeals.length,
    pipelineValue: openDeals.reduce(
      (sum, deal) => sum + Number(deal.value ?? 0),
      0
    ),
    pipelineCurrency: openDeals[0]?.currency ?? "USD",
    companies: companiesResult.count ?? 0,
    activities: activitiesResult.count ?? 0,
  };

  // Shell extras: unread notification badge + profile-menu data
  // (signed-in email and every workspace the user can switch to).
  const notificationCount = await getUnreadNotificationCount(
    supabase,
    context.userId,
  );

  const { data: membershipRows } = await supabase
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", context.userId)
    .order("created_at", { ascending: true });

  const memberships = membershipRows ?? [];
  const { data: workspaceRows } =
    memberships.length > 0
      ? await supabase
          .from("workspaces")
          .select("id, name")
          .in(
            "id",
            memberships.map((membership) => membership.workspace_id),
          )
      : { data: [] as Array<{ id: string; name: string }> };

  const workspaceNameById = new Map(
    (workspaceRows ?? []).map((workspace) => [
      workspace.id as string,
      workspace.name as string,
    ]),
  );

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
      notificationCount={notificationCount}
      userEmail={context.email}
      workspaces={workspaces}
      activeWorkspaceId={context.workspace.id}
    />
  );
}
