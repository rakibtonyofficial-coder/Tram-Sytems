"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { dollarsToCents } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function createProduct(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/products?error=missing-name");
  }

  const { error } = await supabase.from("products").insert({
    workspace_id: context.workspace.id,
    name,
    description: text(formData, "description"),
    price_cents: dollarsToCents(text(formData, "price")) ?? 0,
    currency: text(formData, "currency") ?? "USD",
  });

  if (error) {
    redirect("/control/products?error=create-failed");
  }

  revalidatePath("/control/products");
  redirect("/control/products");
}

export async function updateProduct(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  const name = text(formData, "name");
  if (!id || !name) {
    redirect("/control/products?error=missing-fields");
  }

  const { error } = await supabase
    .from("products")
    .update({
      name,
      description: text(formData, "description"),
      price_cents: dollarsToCents(text(formData, "price")) ?? 0,
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect("/control/products?error=update-failed");
  }

  revalidatePath("/control/products");
  redirect("/control/products");
}

export async function toggleProductActive(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/products");
  }

  const { data: product } = await supabase
    .from("products")
    .select("is_active")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (product) {
    await supabase
      .from("products")
      .update({ is_active: !product.is_active })
      .eq("id", id)
      .eq("workspace_id", context.workspace.id);
  }

  revalidatePath("/control/products");
  redirect("/control/products");
}

export async function deleteProduct(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/products");
  }

  await supabase
    .from("products")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath("/control/products");
  redirect("/control/products");
}
