"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceRole } from "@/types/control/workspace";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isAdminRole(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

const CURRENCY_OPTIONS: readonly string[] = ["EUR", "USD", "GBP", "BDT"];
const TIMEZONE_OPTIONS: readonly string[] = [
  "Asia/Dhaka",
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Kolkata",
  "America/Los_Angeles",
];

/**
 * Updates the signed-in user's own display name (profiles.full_name).
 * The row updated is always the caller's own profile — the id comes
 * from the verified workspace context, never from the form.
 */
export async function updateProfileName(formData: FormData) {
  const context = await getWorkspaceContext();

  const fullName = text(formData, "full_name");
  if (!fullName) {
    redirect("/control/settings?error=invalid-name");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", context.userId);

  if (error) {
    redirect("/control/settings?error=profile-update-failed");
  }

  revalidatePath("/control/settings");
  redirect("/control/settings?saved=profile");
}

/**
 * Renames the active workspace. Owners and admins only — the role is
 * re-checked here on the server, not just hidden in the UI.
 */
export async function updateWorkspaceName(formData: FormData) {
  const context = await getWorkspaceContext();

  if (!isAdminRole(context.role)) {
    redirect("/control/settings?error=forbidden");
  }

  const name = text(formData, "workspace_name");
  if (!name) {
    redirect("/control/settings?error=invalid-workspace-name");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("workspaces")
    .update({ name })
    .eq("id", context.workspace.id);

  if (error) {
    redirect("/control/settings?error=workspace-update-failed");
  }

  revalidatePath("/control/settings");
  redirect("/control/settings?saved=workspace");
}

/**
 * Saves the signed-in user's own preferences (default currency and
 * timezone) into profiles.preferences. Both values are validated
 * against fixed whitelists and merged into whatever preferences the
 * user already has stored, so other keys are never clobbered. Only
 * the caller's own profile row is touched — the id comes from the
 * verified workspace context. If the preferences column is not live
 * yet (migration not run), the read or the write errors and the user
 * is sent back with an honest error instead of a false success.
 */
export async function updatePreferences(formData: FormData) {
  const context = await getWorkspaceContext();

  const currency = text(formData, "default_currency");
  const timezone = text(formData, "timezone");

  if (
    !currency ||
    !CURRENCY_OPTIONS.includes(currency) ||
    !timezone ||
    !TIMEZONE_OPTIONS.includes(timezone)
  ) {
    redirect("/control/settings?error=invalid-preferences");
  }

  const supabase = await createClient();

  const { data: existing, error: readError } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", context.userId)
    .maybeSingle();

  if (readError) {
    redirect("/control/settings?error=preferences-update-failed");
  }

  const existingPreferences: Record<string, unknown> =
    existing?.preferences &&
    typeof existing.preferences === "object" &&
    !Array.isArray(existing.preferences)
      ? (existing.preferences as Record<string, unknown>)
      : {};

  const { error } = await supabase
    .from("profiles")
    .update({
      preferences: {
        ...existingPreferences,
        default_currency: currency,
        timezone,
      },
    })
    .eq("id", context.userId);

  if (error) {
    redirect("/control/settings?error=preferences-update-failed");
  }

  revalidatePath("/control/settings");
  redirect("/control/settings?saved=preferences");
}
