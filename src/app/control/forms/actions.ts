"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  DISPLAY_ONLY_FIELD_TYPES,
  FORM_FIELD_TYPES,
  fieldHasOptions,
  slugifyFieldKey,
  type FormField,
  type FormFieldType,
  type FormSettings,
} from "@/types/control/forms";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseFields(raw: string | null): FormField[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const validTypes = new Set(FORM_FIELD_TYPES.map((t) => t.value));
  const usedKeys = new Set<string>();
  const fields: FormField[] = [];

  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    const label = typeof record.label === "string" ? record.label.trim() : "";
    if (!label) continue;

    const type = (
      typeof record.type === "string" && validTypes.has(record.type as FormFieldType)
        ? record.type
        : "text"
    ) as FormFieldType;

    // Keys always derive from the label slug; suffix on collision.
    let key = slugifyFieldKey(label);
    if (usedKeys.has(key)) {
      let suffix = 2;
      while (usedKeys.has(`${key}_${suffix}`)) suffix += 1;
      key = `${key}_${suffix}`;
    }
    usedKeys.add(key);

    const field: FormField = {
      key,
      label,
      type,
      // Display-only fields (heading / paragraph) are never required.
      required: DISPLAY_ONLY_FIELD_TYPES.includes(type)
        ? false
        : record.required === true,
    };

    if (fieldHasOptions(type) && Array.isArray(record.options)) {
      field.options = record.options.filter(
        (option): option is string =>
          typeof option === "string" && option.trim().length > 0
      );
    }

    // Optional builder extras: kept only when they carry a value,
    // so older forms round-trip byte-identical.
    if (typeof record.placeholder === "string" && record.placeholder.trim()) {
      field.placeholder = record.placeholder.trim();
    }
    if (typeof record.helpText === "string" && record.helpText.trim()) {
      field.helpText = record.helpText.trim();
    }
    if (record.width === "half") {
      field.width = "half";
    }

    fields.push(field);
  }

  return fields;
}

export async function createForm(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/forms?error=missing-name");
  }

  const { data, error } = await supabase
    .from("forms")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: text(formData, "description"),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect("/control/forms?error=create-failed");
  }

  revalidatePath("/control/forms");
  redirect(`/control/forms/${data.id}`);
}

export async function updateForm(formData: FormData) {
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/forms?error=missing-id");
  }

  const name = text(formData, "name");
  if (!name) {
    redirect(`/control/forms/${id}?error=missing-name`);
  }

  const settings: FormSettings = {
    create_contact: formData.get("create_contact") === "on",
  };
  const successMessage = text(formData, "success_message");
  if (successMessage) settings.success_message = successMessage;
  const redirectUrl = text(formData, "redirect_url");
  if (redirectUrl) settings.redirect_url = redirectUrl;
  const submitLabel = text(formData, "submit_label");
  if (submitLabel) settings.submit_label = submitLabel;

  const { error } = await supabase
    .from("forms")
    .update({
      name,
      description: text(formData, "description"),
      is_active: formData.get("is_active") === "on",
      fields: parseFields(text(formData, "fields_json")),
      settings,
    })
    .eq("id", id);

  if (error) {
    redirect(`/control/forms/${id}?error=update-failed`);
  }

  revalidatePath("/control/forms");
  revalidatePath(`/control/forms/${id}`);
  redirect(`/control/forms/${id}?saved=1`);
}

export async function toggleFormActive(formData: FormData) {
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/forms");
  }

  const { error } = await supabase
    .from("forms")
    .update({ is_active: formData.get("is_active") === "true" })
    .eq("id", id);

  if (error) {
    redirect("/control/forms?error=update-failed");
  }

  revalidatePath("/control/forms");
  revalidatePath(`/control/forms/${id}`);
  redirect("/control/forms");
}

export async function setFormActiveInline(
  id: string,
  isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!id) return { ok: false, error: "That form could not be found." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("forms")
    .update({ is_active: isActive })
    .eq("id", id);

  if (error) {
    return { ok: false, error: "Could not update the form. Your change was undone." };
  }

  return { ok: true };
}

export async function deleteForm(formData: FormData) {
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/forms");
  }

  const { error } = await supabase
    .from("forms")
    .delete()
    .eq("id", id);

  if (error) {
    redirect(`/control/forms/${id}?error=delete-failed`);
  }

  revalidatePath("/control/forms");
  redirect("/control/forms");
}
