import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Client Portal data access. Portal users are NOT workspace
 * members: every read goes through a SECURITY DEFINER RPC that
 * resolves the caller's active client_portal_access row from
 * auth.uid() and scopes the result to that client. The helpers
 * here return null when the caller has no active access (RPC
 * returns NULL) — callers render the "no portal access" state.
 * Wrapped in React cache() so the shell and the page share one
 * RPC round trip per request.
 */

export type PortalBalance = {
  currency: string;
  balance_cents: number;
};

export type PortalOverview = {
  workspace_name: string | null;
  company_name: string | null;
  contact_name: string | null;
  email: string;
  active_projects: number;
  open_requests: number;
  outstanding: PortalBalance[];
  next_due_date: string | null;
};

export type PortalProjectSummary = {
  id: string;
  name: string;
  status: string;
  due_date: string | null;
  manager_name: string | null;
  tasks_total: number;
  tasks_done: number;
};

export type PortalMilestone = {
  id: string;
  name: string;
  due_date: string | null;
  completed: boolean;
};

export type PortalTask = {
  id: string;
  title: string;
  status: string;
  due_date: string | null;
  is_subtask: boolean;
};

export type PortalFile = {
  id: string;
  name: string;
  size_bytes: number | null;
  created_at: string;
};

export type PortalProjectDetail = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  start_date: string | null;
  due_date: string | null;
  manager_name: string | null;
  tasks_total: number;
  tasks_done: number;
  milestones: PortalMilestone[];
  tasks: PortalTask[];
  files: PortalFile[];
};

export type PortalInvoice = {
  id: string;
  number: string;
  status: string;
  issue_date: string;
  due_date: string | null;
  currency: string;
  total_cents: number;
  paid_cents: number;
  balance_cents: number;
};

export type PortalRequest = {
  id: string;
  title: string;
  details: string | null;
  project_id: string;
  project_name: string | null;
  task_status: string | null;
  created_at: string;
};

export type PortalInvitePreview = {
  workspace_name: string | null;
  company_name: string | null;
  contact_name: string | null;
  status: string;
};

export const getPortalOverview = cache(
  async (): Promise<PortalOverview | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_portal_overview");
    if (error || !data) return null;
    return data as PortalOverview;
  }
);

export const getPortalProjects = cache(
  async (): Promise<PortalProjectSummary[] | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_portal_projects");
    if (error || !data) return null;
    return data as PortalProjectSummary[];
  }
);

export async function getPortalProject(
  id: string
): Promise<PortalProjectDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_portal_project", {
    p_id: id,
  });
  if (error || !data) return null;
  return data as PortalProjectDetail;
}

export const getPortalInvoices = cache(
  async (): Promise<PortalInvoice[] | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_portal_invoices");
    if (error || !data) return null;
    return data as PortalInvoice[];
  }
);

export const getPortalRequests = cache(
  async (): Promise<PortalRequest[] | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_portal_requests");
    if (error || !data) return null;
    return data as PortalRequest[];
  }
);

/** Human-friendly client label: contact name, else company, else workspace client. */
export function portalClientLabel(overview: PortalOverview): string {
  return (
    overview.contact_name ??
    overview.company_name ??
    "there"
  );
}

export function portalProgress(project: {
  tasks_total: number;
  tasks_done: number;
}): number {
  if (!project.tasks_total || project.tasks_total <= 0) return 0;
  return Math.round((project.tasks_done / project.tasks_total) * 100);
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPortalDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatPortalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
