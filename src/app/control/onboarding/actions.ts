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
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  if (!name || slug.length < 3) {
    redirect("/control/onboarding?error=invalid-slug");
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/control/login");
  }

  const { error } = await supabase.rpc("create_workspace", {
    workspace_name: name,
    workspace_slug: slug,
  });

  if (error) {
    redirect("/control/onboarding?error=creation-failed");
  }

  // The workspace exists now. Give it the default sales pipeline
  // every workspace is expected to start with, and make it the
  // active workspace so the user lands in the workspace they just
  // created. Both steps are best-effort: neither may fail the
  // creation that already succeeded.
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