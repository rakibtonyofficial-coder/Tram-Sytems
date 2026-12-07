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

  // Verify the JWT before using its identity for workspace access.
  const [{ data: claimsData, error: authError }, cookieStore] =
    await Promise.all([supabase.auth.getClaims(), cookies()]);
  const userId = claimsData?.claims?.sub ?? null;
  const email =
    typeof claimsData?.claims?.email === "string"
      ? claimsData.claims.email
      : null;

  if (authError || !userId) {
    redirect("/control/login");
  }

  // 2. Find the user's workspace membership. If the user picked a
  // workspace via the profile-menu switcher, a cookie names it — honour
  // it only when a membership for THIS user exists (never trust the
  // cookie alone); otherwise fall back to their first membership.
  // The preferred membership and workspace lookups run in parallel;
  // the cookie is accepted only when the membership query confirms it.
  const preferredWorkspaceId = cookieStore.get("tc_active_workspace")?.value;

  let membership: WorkspaceMembership | null = null;
  let selectedWorkspace: Workspace | null = null;

  if (preferredWorkspaceId) {
    // The preferred workspace ID is a cookie, so it cannot establish
    // access by itself. Resolve both records together, then use them
    // only when the membership query confirms this user belongs to it.
    const [membershipResult, workspaceResult] = await Promise.all([
      supabase
        .from("workspace_members")
        .select("id, workspace_id, user_id, role, created_at")
        .eq("user_id", userId)
        .eq("workspace_id", preferredWorkspaceId)
        .maybeSingle(),
      supabase
        .from("workspaces")
        .select("id, name, slug, created_by, created_at, updated_at")
        .eq("id", preferredWorkspaceId)
        .maybeSingle(),
    ]);

    if (membershipResult.error) {
      throw new Error("Unable to verify workspace membership.");
    }
    membership = membershipResult.data as WorkspaceMembership | null;
    if (membership) {
      if (workspaceResult.error || !workspaceResult.data) {
        throw new Error("Unable to load the active workspace.");
      }
      selectedWorkspace = workspaceResult.data as Workspace;
    }
  }

  // Query the first membership only when there is no valid preferred one.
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

  // A valid preferred workspace was already fetched in parallel with its
  // membership. The fallback path still loads the workspace by the verified
  // membership ID.
  if (!selectedWorkspace) {
    const { data: workspace, error: workspaceError } = await supabase
      .from("workspaces")
      .select("id, name, slug, created_by, created_at, updated_at")
      .eq("id", membership.workspace_id)
      .maybeSingle();

    if (workspaceError || !workspace) {
      throw new Error("Unable to load the active workspace.");
    }
    selectedWorkspace = workspace as Workspace;
  }

  // 4. Return the verified workspace context
  return {
    userId,
    email,
    workspace: selectedWorkspace,
    membership: membership as WorkspaceMembership,
    role: membership.role as WorkspaceMembership["role"],
  };
  }
);
