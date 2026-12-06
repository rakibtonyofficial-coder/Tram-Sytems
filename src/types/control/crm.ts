export type LifecycleStage =
  | "lead"
  | "prospect"
  | "customer"
  | "partner"
  | "inactive";

export type Company = {
  id: string;
  workspace_id: string;
  name: string;
  website: string | null;
  industry: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Contact = {
  id: string;
  workspace_id: string;
  company_id: string | null;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  lifecycle_stage: LifecycleStage;
  source: string | null;
  assigned_to: string | null;
  notes: string | null;
  custom_fields: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type Pipeline = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  is_default: boolean;
  position: number;
};

export type PipelineStage = {
  id: string;
  workspace_id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
};

export type Deal = {
  id: string;
  workspace_id: string;
  pipeline_id: string;
  stage_id: string;
  contact_id: string | null;
  company_id: string | null;
  title: string;
  value: number;
  currency: string;
  status: "open" | "won" | "lost";
  expected_close_date: string | null;
  assigned_to: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type Activity = {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  company_id: string | null;
  deal_id: string | null;
  activity_type:
    | "call"
    | "meeting"
    | "email"
    | "task"
    | "note"
    | "follow_up"
    | "form_submission";
  title: string;
  description: string | null;
  due_at: string | null;
  completed_at: string | null;
  assigned_to: string | null;
  created_at: string;
};

export function contactName(contact: Pick<Contact, "first_name" | "last_name">): string {
  return [contact.first_name, contact.last_name].filter(Boolean).join(" ");
}
