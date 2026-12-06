import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import DashboardClient from "./dashboard-client";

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

  return (
    <DashboardClient
      workspaceName={context.workspace.name}
      userName={userName}
      userRole={roleLabels[context.role] ?? "Workspace Member"}
    />
  );
}
