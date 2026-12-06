"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { parseSections } from "@/lib/control/sections";
import { templateSections } from "@/lib/control/page-templates";
import { createClient } from "@/lib/supabase/server";
import { slugifySlug, type SiteTheme } from "@/types/control/pages";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

function parseTheme(formData: FormData): SiteTheme {
  const color = text(formData, "primary_color");
  return color ? { primary_color: color } : {};
}

export async function createSite(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/pages?error=missing-name");
  }

  const slug = slugifySlug(text(formData, "slug") ?? name);

  const { error } = await supabase.from("sites").insert({
    workspace_id: context.workspace.id,
    name,
    slug,
    theme: parseTheme(formData),
    is_published: formData.get("is_published") === "on",
  });

  if (error) {
    redirect(
      isUniqueViolation(error)
        ? "/control/pages?error=slug-taken"
        : "/control/pages?error=create-failed"
    );
  }

  revalidatePath("/control/pages");
  redirect("/control/pages?saved=site");
}

export async function updateSite(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/pages");
  }

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/pages?error=missing-name");
  }

  const slug = slugifySlug(text(formData, "slug") ?? name);

  const { error } = await supabase
    .from("sites")
    .update({
      name,
      slug,
      theme: parseTheme(formData),
      is_published: formData.get("is_published") === "on",
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(
      isUniqueViolation(error)
        ? "/control/pages?error=slug-taken"
        : "/control/pages?error=update-failed"
    );
  }

  revalidatePath("/control/pages");
  redirect("/control/pages?saved=site");
}

export async function deleteSite(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/pages");
  }

  const { error } = await supabase
    .from("sites")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect("/control/pages?error=delete-failed");
  }

  revalidatePath("/control/pages");
  redirect("/control/pages");
}

export async function createPage(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const siteId = text(formData, "site_id");
  const title = text(formData, "title");
  if (!siteId || !title) {
    redirect("/control/pages?error=missing-fields");
  }

  const slug = slugifySlug(text(formData, "slug") ?? title);

  const { data, error } = await supabase
    .from("site_pages")
    .insert({
      workspace_id: context.workspace.id,
      site_id: siteId,
      title,
      slug,
      sections: templateSections(text(formData, "template")),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(
      isUniqueViolation(error)
        ? "/control/pages?error=slug-taken"
        : "/control/pages?error=create-failed"
    );
  }

  revalidatePath("/control/pages");
  redirect(`/control/pages/${data.id}`);
}

export async function updatePage(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/pages?error=missing-id");
  }

  const title = text(formData, "title");
  if (!title) {
    redirect(`/control/pages/${id}?error=missing-title`);
  }

  const slug = slugifySlug(text(formData, "slug") ?? title);

  const { error } = await supabase
    .from("site_pages")
    .update({
      title,
      slug,
      is_published: formData.get("is_published") === "on",
      sections: parseSections(text(formData, "sections_json")),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(
      isUniqueViolation(error)
        ? `/control/pages/${id}?error=slug-taken`
        : `/control/pages/${id}?error=update-failed`
    );
  }

  revalidatePath("/control/pages");
  revalidatePath(`/control/pages/${id}`);
  redirect(`/control/pages/${id}?saved=1`);
}

export async function deletePage(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/pages");
  }

  const { error } = await supabase
    .from("site_pages")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/pages/${id}?error=delete-failed`);
  }

  revalidatePath("/control/pages");
  redirect("/control/pages");
}
