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

  return (
    <ControlShell
      workspaceName={context.workspace.name}
      userName={userName}
      userRole={roleLabels[context.role] ?? "Team Member"}
      userInitials={initials || "T"}
      section={section}
    >
      {children}
    </ControlShell>
  );
}
