"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

/**
 * Client Portal admin actions. Every action re-checks the
 * caller's role (owner / admin / manager) on top of the RLS
 * policies on client_portal_access, and scopes every write
 * to the caller's active workspace.
 *
 * No email is ever sent: creating an invite only creates the
 * access row; the admin shares the /portal/join/<token> link
 * manually (the UI says so wherever the link is shown).
 */

const MANAGER_ROLES = ["owner", "admin", "manager"] as const;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function backPath(formData: FormData): string {
  const next = text(formData, "next");
  if (next && next.startsWith("/control/") && !next.startsWith("//")) {
    return next;
  }
  return "/control/portal";
}

function fail(path: string, code: string): never {
  redirect(`${path}?error=${encodeURIComponent(code)}`);
}

export async function createPortalInvite(formData: FormData) {
  const context = await getWorkspaceContext();
  const back = backPath(formData);

  if (!(MANAGER_ROLES as readonly string[]).includes(context.role)) {
    fail(back, "forbidden");
  }

  const email = text(formData, "email")?.toLowerCase();
  if (!email || !email.includes("@")) {
    fail(back, "email-required");
  }

  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  let companyId = text(formData, "company_id");
  const contactId = text(formData, "contact_id");

  // Validate the company belongs to this workspace.
  if (companyId) {
    const { data: company } = await supabase
      .from("companies")
      .select("id")
      .eq("id", companyId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!company) fail(back, "company-not-found");
  }

  // Validate the contact; a contact can supply the company.
  if (contactId) {
    const { data: contact } = await supabase
      .from("contacts")
      .select("id, company_id")
      .eq("id", contactId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!contact) fail(back, "contact-not-found");
    if (companyId && contact.company_id && contact.company_id !== companyId) {
      fail(back, "contact-company-mismatch");
    }
    if (!companyId) {
      companyId = (contact.company_id as string | null) ?? null;
    }
  }

  if (!companyId && !contactId) {
    fail(back, "client-required");
  }

  const { error } = await supabase.from("client_portal_access").insert({
    workspace_id: workspaceId,
    company_id: companyId,
    contact_id: contactId,
    email,
    status: "invited",
    created_by: context.userId,
  });

  if (error) {
    fail(back, "invite-failed");
  }

  revalidatePath("/control/portal");
  if (companyId) {
    revalidatePath(`/control/crm/companies/${companyId}`);
  }
  redirect(`${back}?portal=invited`);
}

export async function revokePortalAccess(formData: FormData) {
  const context = await getWorkspaceContext();
  const back = backPath(formData);

  if (!(MANAGER_ROLES as readonly string[]).includes(context.role)) {
    fail(back, "forbidden");
  }

  const id = text(formData, "id");
  if (!id) fail(back, "missing-id");

  const supabase = await createClient();
  const { error } = await supabase
    .from("client_portal_access")
    .update({ status: "revoked" })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) fail(back, "update-failed");

  revalidatePath("/control/portal");
  redirect(`${back}?portal=revoked`);
}

export async function reactivatePortalAccess(formData: FormData) {
  const context = await getWorkspaceContext();
  const back = backPath(formData);

  if (!(MANAGER_ROLES as readonly string[]).includes(context.role)) {
    fail(back, "forbidden");
  }

  const id = text(formData, "id");
  if (!id) fail(back, "missing-id");

  const supabase = await createClient();

  const { data: row } = await supabase
    .from("client_portal_access")
    .select("id, user_id")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!row) fail(back, "not-found");

  // An invite that was once accepted goes straight back to
  // active; one that never accepted returns to invited.
  const nextStatus = row.user_id ? "active" : "invited";

  const { error } = await supabase
    .from("client_portal_access")
    .update({ status: nextStatus })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) fail(back, "update-failed");

  revalidatePath("/control/portal");
  redirect(`${back}?portal=reactivated`);
}
