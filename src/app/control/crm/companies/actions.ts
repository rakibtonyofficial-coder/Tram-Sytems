"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { COMPANY_SIZES, COMPANY_STATUSES } from "./types";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function companySize(formData: FormData): string | null {
  const value = text(formData, "size");
  return value && (COMPANY_SIZES as readonly string[]).includes(value)
    ? value
    : null;
}

function companyStatus(formData: FormData): string {
  const value = text(formData, "status");
  return value && (COMPANY_STATUSES as readonly string[]).includes(value)
    ? value
    : "active";
}

function moneyValue(formData: FormData, key: string): number | null {
  const value = text(formData, key);
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export async function createCompany(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/crm/companies?error=missing-name");
  }

  const { error } = await supabase.from("companies").insert({
    workspace_id: context.workspace.id,
    name,
    website: text(formData, "website"),
    industry: text(formData, "industry"),
    phone: text(formData, "phone"),
    email: text(formData, "email"),
    address: text(formData, "address"),
    notes: text(formData, "notes"),
    size: companySize(formData),
    annual_revenue: moneyValue(formData, "annual_revenue"),
    status: companyStatus(formData),
    country: text(formData, "country"),
  });

  if (error) {
    redirect("/control/crm/companies?error=create-failed");
  }

  revalidatePath("/control/crm/companies");
  redirect("/control/crm/companies");
}

export async function updateCompany(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/crm/companies");
  }

  const { error } = await supabase
    .from("companies")
    .update({
      name: text(formData, "name"),
      website: text(formData, "website"),
      industry: text(formData, "industry"),
      phone: text(formData, "phone"),
      email: text(formData, "email"),
      address: text(formData, "address"),
      notes: text(formData, "notes"),
      size: companySize(formData),
      annual_revenue: moneyValue(formData, "annual_revenue"),
      status: companyStatus(formData),
      country: text(formData, "country"),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/crm/companies/${id}?error=update-failed`);
  }

  revalidatePath("/control/crm/companies");
  revalidatePath(`/control/crm/companies/${id}`);
  redirect(`/control/crm/companies/${id}`);
}
