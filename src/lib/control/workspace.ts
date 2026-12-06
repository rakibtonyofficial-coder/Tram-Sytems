
import { cache } from "react";
import { cookies } from "next/headers";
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

  // 2. Find the user's workspace membership. If the user picked a
  // workspace via the profile-menu switcher, a cookie names it — honour
  // it only when a membership for THIS user exists (never trust the
  // cookie alone); otherwise fall back to their first membership.
  const cookieStore = await cookies();
  const preferredWorkspaceId = cookieStore.get("tc_active_workspace")?.value;

  let membership = null;

  if (preferredWorkspaceId) {
    const { data } = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("user_id", user.id)
      .eq("workspace_id", preferredWorkspaceId)
      .maybeSingle();
    membership = data;
  }

  if (!membership) {
    const { data, error: membershipError } = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (membershipError) {
      throw new Error("Unable to verify workspace membership.");
    }

    membership = data;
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
