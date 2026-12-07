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

  // The proxy has already refreshed and cryptographically verified this
  // request's JWT with getClaims(). Read the refreshed session from its
  // cookie here instead of verifying the same token a second time during
  // every authenticated page render.
  const [{ data: sessionData, error: authError }, cookieStore] =
    await Promise.all([supabase.auth.getSession(), cookies()]);
  const session = sessionData.session;
  const userId = session?.user.id ?? null;
  const email = session?.user.email ?? null;

  if (authError || !userId) {
    redirect("/control/login");
  }

  // 2. Find the user's workspace membership. If the user picked a
  // workspace via the profile-menu switcher, a cookie names it — honour
  // it only when a membership for THIS user exists (never trust the
  // cookie alone); otherwise fall back to their first membership.
  // The two lookups are independent, so they run in parallel; the
  // selection below applies the original precedence exactly: a cookie
  // hit wins outright (the fallback result, including any error, is
  // ignored), and only on a cookie miss does the fallback decide.
  const preferredWorkspaceId = cookieStore.get("tc_active_workspace")?.value;

  let membership: WorkspaceMembership | null = null;

  if (preferredWorkspaceId) {
    const { data, error } = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("user_id", userId)
      .eq("workspace_id", preferredWorkspaceId)
      .maybeSingle();

    if (error) {
      throw new Error("Unable to verify workspace membership.");
    }
    membership = data as WorkspaceMembership | null;
  }

  // The common path uses the preferred workspace cookie and performs only
  // one membership lookup. Query the fallback only when there is no valid
  // preferred membership, instead of always paying for both queries.
  if (!membership) {
    const { data, error } = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error("Unable to verify workspace membership.");
    }
    membership = data as WorkspaceMembership | null;
  }

  if (!membership) {
    redirect("/control/onboarding");
  }

  // 3. Load the workspace belonging to that membership. This depends on
  // step 2's result, so it stays sequential.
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
    userId,
    email,
    workspace: workspace as Workspace,
    membership: membership as WorkspaceMembership,
    role: membership.role as WorkspaceMembership["role"],
  };
  }
);
