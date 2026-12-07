
"use server";

import { redirect } from "next/navigation";
import {
  activateWorkspaceCookie,
  findWorkspaceIdBySlug,
  seedDefaultPipeline,
} from "@/lib/control/default-pipeline";
import { createClient } from "@/lib/supabase/server";

export async function createWorkspace(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase();

  if (name.length < 2 || name.length > 100) {
    redirect("/control/setup?error=invalid-name");
  }

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    redirect("/control/setup?error=invalid-slug");
  }

  const supabase = await createClient();

  const { data: { user }, error: userError } =
    await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/control/login");
  }

  const { error } = await supabase.rpc("create_workspace", {
    workspace_name: name,
    workspace_slug: slug,
  });

  if (error) {
    console.error("Workspace creation failed:", error.message);
    redirect("/control/setup?error=creation-failed");
  }

  // Same post-creation steps as onboarding: seed the default sales
  // pipeline and make the new workspace the active one. Both are
  // best-effort and must never fail the creation that succeeded.
  const workspaceId = await findWorkspaceIdBySlug(supabase, slug);
  if (workspaceId) {
    await seedDefaultPipeline(supabase, workspaceId, user.id);
    try {
      await activateWorkspaceCookie(workspaceId);
    } catch {
      // Cookie failed to set — the dashboard still loads with the
      // fallback workspace resolution.
    }
  }

  redirect("/control/dashboard");
}
