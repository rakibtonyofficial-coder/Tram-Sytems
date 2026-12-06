"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceRole } from "@/types/control/workspace";

const INVITABLE_ROLES = ["admin", "manager", "member", "client"] as const;
const ASSIGNABLE_ROLES = ["admin", "manager", "member", "client"] as const;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isAdminRole(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Loads the target membership row and enforces every server-side
 * rule for member administration. Returns null (after redirect)
 * when any check fails — redirects throw, so callers never see
 * the failure path continue.
 */
async function loadManageableMembership(formData: FormData) {
  const context = await getWorkspaceContext();

  if (!isAdminRole(context.role)) {
    redirect("/control/team?error=forbidden");
  }

  const membershipId = text(formData, "membership_id");
  if (!membershipId) {
    redirect("/control/team?error=missing-member");
  }

  const supabase = await createClient();

  const { data: target } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role")
    .eq("id", membershipId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!target) {
    redirect("/control/team?error=member-not-found");
  }

  // The workspace owner can never be changed or removed here,
  // and an admin cannot act on their own membership row.
  if (target.role === "owner" || target.user_id === context.userId) {
    redirect("/control/team?error=protected-member");
  }

  return { context, supabase, target };
}

export async function changeMemberRole(formData: FormData) {
  const { supabase, target } = await loadManageableMembership(formData);

  const role = text(formData, "role");
  if (!role || !(ASSIGNABLE_ROLES as readonly string[]).includes(role)) {
    redirect("/control/team?error=invalid-role");
  }

  const { error } = await supabase
    .from("workspace_members")
    .update({ role })
    .eq("id", target.id)
    .eq("workspace_id", target.workspace_id);

  if (error) {
    redirect("/control/team?error=update-failed");
  }

  revalidatePath("/control/team");
  redirect("/control/team?saved=1");
}

export async function removeMember(formData: FormData) {
  const { supabase, target } = await loadManageableMembership(formData);

  const { error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("id", target.id)
    .eq("workspace_id", target.workspace_id);

  if (error) {
    redirect("/control/team?error=remove-failed");
  }

  revalidatePath("/control/team");
  redirect("/control/team?saved=1");
}

export async function createInvite(formData: FormData) {
  const context = await getWorkspaceContext();

  if (!isAdminRole(context.role)) {
    redirect("/control/team?error=forbidden");
  }

  const email = text(formData, "email")?.toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    redirect("/control/team?error=invalid-email");
  }

  const role = text(formData, "role") ?? "member";
  if (!(INVITABLE_ROLES as readonly string[]).includes(role)) {
    redirect("/control/team?error=invalid-role");
  }

  const supabase = await createClient();

  const { error } = await supabase.from("workspace_invites").insert({
    workspace_id: context.workspace.id,
    email,
    role,
    invited_by: context.userId,
  });

  if (error) {
    redirect("/control/team?error=invite-failed");
  }

  revalidatePath("/control/team");
  redirect("/control/team?saved=1");
}

export async function revokeInvite(formData: FormData) {
  const context = await getWorkspaceContext();

  if (!isAdminRole(context.role)) {
    redirect("/control/team?error=forbidden");
  }

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/team?error=missing-invite");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("workspace_invites")
    .update({ status: "revoked" })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .eq("status", "pending");

  if (error) {
    redirect("/control/team?error=revoke-failed");
  }

  revalidatePath("/control/team");
  redirect("/control/team?saved=1");
}
