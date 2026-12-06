export type FormFieldType =
  | "text"
  | "email"
  | "phone"
  | "textarea"
  | "number"
  | "select";

export type FormField = {
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  options?: string[];
};

export type FormSettings = {
  create_contact?: boolean;
  success_message?: string;
  redirect_url?: string;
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
};

export const FORM_FIELD_TYPES: { value: FormFieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Dropdown" },
];

export function slugifyFieldKey(label: string): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug.length > 0 ? slug : "field";
}
