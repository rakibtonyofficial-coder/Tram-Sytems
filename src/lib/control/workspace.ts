
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  Workspace,
  WorkspaceMembership,
  WorkspaceContext,
} from "@/types/control/workspace";

// Wrapped in React cache(): the dashboard layout and every page both call
// this, and without dedupe each navigation paid for the same auth +
// membership + workspace queries twice.
export const getWorkspaceContext = cache(
  async (): Promise<WorkspaceContext> => {
  const supabase = await createClient();

  // 1. Verify authentication
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/control/login");
  }

  // 2. Find the user's workspace membership
  const {
    data: membership,
    error: membershipError,
  } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    throw new Error("Unable to verify workspace membership.");
  }

  if (!membership) {
    redirect("/control/onboarding");
  }

  // 3. Load the workspace belonging to that membership
  const {
    data: workspace,
    error: workspaceError,
  } = await supabase
    .from("workspaces")
    .select("id, name, slug, created_by, created_at, updated_at")
    .eq("id", membership.workspace_id)
    .maybeSingle();

  if (workspaceError || !workspace) {
    throw new Error("Unable to load the active workspace.");
  }

  // 4. Return the verified workspace context
  return {
    userId: user.id,
    email: user.email ?? null,
    workspace: workspace as Workspace,
    membership: membership as WorkspaceMembership,
    role: membership.role as WorkspaceMembership["role"],
  };
  }
);
