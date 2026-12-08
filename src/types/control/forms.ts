export type FormFieldType =
  | "text"
  | "email"
  | "phone"
  | "textarea"
  | "number"
  | "select"
  | "radio"
  | "checkboxes"
  | "checkbox"
  | "date"
  | "url"
  | "heading"
  | "paragraph";

export type FormFieldWidth = "full" | "half";

export type FormField = {
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options?: string[];
  /** Optional extras (added with the visual builder). All optional so
   *  forms saved before they existed keep working untouched. */
  placeholder?: string;
  helpText?: string;
  width?: FormFieldWidth;
};

export type FormSettings = {
  create_contact?: boolean;
  success_message?: string;
  redirect_url?: string;
  submit_label?: string;
};

export type Form = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  fields: FormField[];
  settings: FormSettings;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type FormSubmission = {
  id: string;
  workspace_id: string;
  form_id: string;
  contact_id: string | null;
  data: Record<string, unknown>;
  created_at: string;
};

export type PublicForm = {
  id: string;
  name: string;
  description: string | null;
  fields: FormField[];
  success_message: string | null;
  redirect_url: string | null;
  submit_label: string | null;
};

/** Values a public submission sends per field key: plain strings for
 *  most types, a string array for `checkboxes`, a boolean for the
 *  single consent `checkbox`. Display-only fields send nothing. */
export type PublicFormData = Record<string, string | string[] | boolean>;

export const FORM_FIELD_TYPES: { value: FormFieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Dropdown" },
  { value: "radio", label: "Multiple choice" },
  { value: "checkboxes", label: "Checkboxes" },
  { value: "checkbox", label: "Consent checkbox" },
  { value: "date", label: "Date" },
  { value: "url", label: "Website URL" },
  { value: "heading", label: "Heading" },
  { value: "paragraph", label: "Paragraph text" },
];

/** Display-only types: they render content, collect nothing, and are
 *  never required. Their `label` carries the text they show. */
export const DISPLAY_ONLY_FIELD_TYPES: FormFieldType[] = ["heading", "paragraph"];

export function isDisplayOnlyField(field: FormField): boolean {
  return DISPLAY_ONLY_FIELD_TYPES.includes(field.type);
}

/** Types whose answer is picked from an editable options list. */
export const OPTION_FIELD_TYPES: FormFieldType[] = ["select", "radio", "checkboxes"];

export function fieldHasOptions(type: FormFieldType): boolean {
  return OPTION_FIELD_TYPES.includes(type);
}

/** Types that accept a placeholder (single-line inputs, textarea and
 *  the dropdown's prompt). */
export function fieldHasPlaceholder(type: FormFieldType): boolean {
  return ["text", "email", "phone", "textarea", "number", "url", "select"].includes(type);
}

export function formFieldTypeLabel(type: FormFieldType): string {
  return FORM_FIELD_TYPES.find((entry) => entry.value === type)?.label ?? type;
}

/** The submit button text for a public form: the saved label, or the
 *  default when none was set. */
export function publicSubmitLabel(form: Pick<PublicForm, "submit_label">): string {
  const label = form.submit_label?.trim();
  return label ? label : "Submit";
}

/**
 * Group fields into render rows for the half-width layout: two
 * consecutive half-width fields share a row; a lone half-width field
 * gets a row of its own (rendered at half width); full-width fields
 * are always a row of one. Used identically by every public renderer
 * and the builder canvas so the layout matches everywhere.
 */
export function groupFormFieldRows(fields: FormField[]): FormField[][] {
  const rows: FormField[][] = [];
  let index = 0;
  while (index < fields.length) {
    const field = fields[index];
    const next = fields[index + 1];
    if (field.width === "half" && next && next.width === "half") {
      rows.push([field, next]);
      index += 2;
    } else {
      rows.push([field]);
      index += 1;
    }
  }
  return rows;
}

export function slugifyFieldKey(label: string): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug.length > 0 ? slug : "field";
}
