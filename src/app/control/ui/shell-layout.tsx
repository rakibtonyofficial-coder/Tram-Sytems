import { getUnreadNotificationCount } from "@/lib/control/notify";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import ControlShell from "./control-shell";

const roleLabels: Record<string, string> = {
  owner: "Workspace Owner",
  admin: "Administrator",
  manager: "Manager",
  member: "Team Member",
  client: "Client",
};

export default async function ShellLayout({
  section,
  children,
}: {
  section: string;
  children: React.ReactNode;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  // Shell extras in ONE parallel wave: the profile display name, the
  // unread notification badge and the membership list behind the
  // profile-menu workspace switcher. None of them depends on another's
  // result (previously these ran as three sequential round trips).
  const [profileResult, notificationCount, membershipResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("full_name")
        .eq("id", context.userId)
        .maybeSingle(),
      getUnreadNotificationCount(supabase, context.userId),
      supabase
        .from("workspace_members")
        .select("workspace_id, role")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: true }),
    ]);

  const profile = profileResult.data;

  const userName =
    profile?.full_name?.trim() ||
    context.email?.split("@")[0] ||
    "Workspace member";

  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part: string) => part.charAt(0).toUpperCase())
    .join("");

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
    <ControlShell
      workspaceName={context.workspace.name}
      userName={userName}
      userRole={roleLabels[context.role] ?? "Team Member"}
      userInitials={initials || "T"}
      section={section}
      notificationCount={notificationCount}
      userEmail={context.email}
      workspaces={workspaces}
      activeWorkspaceId={context.workspace.id}
    >
      {children}
    </ControlShell>
  );
}
