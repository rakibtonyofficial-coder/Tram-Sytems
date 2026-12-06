"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Sign the current user out and return to the login screen. Used by the
// profile menu in the app shell (there was previously no sign-out at all).
export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete("tc_active_workspace");
  redirect("/control/login");
}

// Switch the active workspace. The choice is stored in a cookie and only
// honoured by getWorkspaceContext() when a real membership exists for
// the signed-in user — the cookie alone grants nothing.
export async function switchWorkspaceAction(formData: FormData) {
  const workspaceId = String(formData.get("workspace_id") ?? "");
  if (!workspaceId) redirect("/control/dashboard");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/control/login");

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("user_id", user.id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (membership) {
    const cookieStore = await cookies();
    cookieStore.set("tc_active_workspace", workspaceId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  redirect("/control/dashboard");
}
