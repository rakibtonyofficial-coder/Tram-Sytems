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

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();

  const userName =
    profile?.full_name?.trim() ||
    context.email?.split("@")[0] ||
    "Workspace member";

  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part: string) => part.charAt(0).toUpperCase())
    .join("");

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
