"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { MemberType, WorkspaceRole } from "@/types/control/workspace";

const MEMBER_TYPES: MemberType[] = ["employee", "freelancer", "contractor"];
const RATE_CURRENCIES = ["BDT", "USD", "EUR"] as const;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function canManagePeople(role: WorkspaceRole): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

function detailPath(userId: string, suffix = ""): string {
  return `/control/team/people/${userId}${suffix}`;
}

/**
 * Saves the people-management fields on a membership row
 * (member type, department, weekly capacity, hourly rate).
 * Restricted to owner / admin / manager — anyone else is sent
 * back with a visible error. Role changes are NOT handled
 * here; they stay on the Team page (owner / admin only).
 */
export async function updatePerson(formData: FormData) {
  const context = await getWorkspaceContext();
  const userId = text(formData, "user_id");

  if (!userId) {
    redirect("/control/team/people?error=member-not-found");
  }

  if (!canManagePeople(context.role)) {
    redirect(detailPath(userId, "?error=forbidden"));
  }

  const supabase = await createClient();

  const { data: target } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("user_id", userId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!target) {
    redirect("/control/team/people?error=member-not-found");
  }

  const memberType = text(formData, "member_type") ?? "employee";
  if (!(MEMBER_TYPES as readonly string[]).includes(memberType)) {
    redirect(detailPath(userId, "?error=invalid-type"));
  }

  // Department must belong to this workspace (or be empty).
  let departmentId: string | null = null;
  const departmentRaw = text(formData, "department_id");
  if (departmentRaw) {
    const { data: department } = await supabase
      .from("departments")
      .select("id")
      .eq("id", departmentRaw)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle();
    if (!department) {
      redirect(detailPath(userId, "?error=invalid-department"));
    }
    departmentId = departmentRaw;
  }

  const capacityRaw = text(formData, "capacity_hours");
  const capacity = capacityRaw ? Number.parseFloat(capacityRaw) : 40;
  if (!Number.isFinite(capacity) || capacity < 0 || capacity > 168) {
    redirect(detailPath(userId, "?error=invalid-capacity"));
  }

  // The form collects the rate in major units; it is stored
  // as integer cents. An empty field clears the rate.
  let hourlyRateCents: number | null = null;
  const rateRaw = text(formData, "hourly_rate");
  if (rateRaw) {
    const rate = Number.parseFloat(rateRaw);
    if (!Number.isFinite(rate) || rate < 0) {
      redirect(detailPath(userId, "?error=invalid-rate"));
    }
    hourlyRateCents = Math.round(rate * 100);
  }

  const currencyRaw = text(formData, "rate_currency") ?? "BDT";
  const rateCurrency = (RATE_CURRENCIES as readonly string[]).includes(
    currencyRaw,
  )
    ? currencyRaw
    : "BDT";

  const { error } = await supabase
    .from("workspace_members")
    .update({
      member_type: memberType,
      department_id: departmentId,
      capacity_hours: capacity,
      hourly_rate_cents: hourlyRateCents,
      rate_currency: rateCurrency,
    })
    .eq("id", target.id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(detailPath(userId, "?error=update-failed"));
  }

  revalidatePath("/control/team/people");
  revalidatePath(detailPath(userId));
  redirect(detailPath(userId, "?saved=1"));
}
