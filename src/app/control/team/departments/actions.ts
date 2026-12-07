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

function canManage(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

const PAGE = "/control/team/departments";

async function requireManager() {
  const context = await getWorkspaceContext();
  if (!canManage(context.role)) {
    redirect(`${PAGE}?error=forbidden`);
  }
  return context;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

export async function createDepartment(formData: FormData) {
  const context = await requireManager();

  const name = text(formData, "name");
  if (!name) {
    redirect(`${PAGE}?error=name-required`);
  }
  const description = text(formData, "description");

  const supabase = await createClient();
  const { error } = await supabase.from("departments").insert({
    workspace_id: context.workspace.id,
    name,
    description,
    created_by: context.userId,
  });

  if (error) {
    redirect(
      `${PAGE}?error=${isUniqueViolation(error) ? "name-taken" : "create-failed"}`
    );
  }

  revalidatePath(PAGE);
  revalidatePath("/control/team/people");
  redirect(`${PAGE}?saved=1`);
}

export async function updateDepartment(formData: FormData) {
  const context = await requireManager();

  const id = text(formData, "id");
  if (!id) {
    redirect(`${PAGE}?error=not-found`);
  }
  const name = text(formData, "name");
  if (!name) {
    redirect(`${PAGE}?error=name-required`);
  }
  const description = text(formData, "description");

  const supabase = await createClient();
  const { error } = await supabase
    .from("departments")
    .update({ name, description })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(
      `${PAGE}?error=${isUniqueViolation(error) ? "name-taken" : "update-failed"}`
    );
  }

  revalidatePath(PAGE);
  revalidatePath("/control/team/people");
  redirect(`${PAGE}?saved=1`);
}

export async function deleteDepartment(formData: FormData) {
  const context = await requireManager();

  const id = text(formData, "id");
  if (!id) {
    redirect(`${PAGE}?error=not-found`);
  }

  const supabase = await createClient();
  // Members are never deleted with a department: their
  // department_id is set to NULL by the foreign key
  // (ON DELETE SET NULL) and they stay in the workspace.
  const { error } = await supabase
    .from("departments")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${PAGE}?error=delete-failed`);
  }

  revalidatePath(PAGE);
  revalidatePath("/control/team/people");
  redirect(`${PAGE}?saved=1`);
}
