export type PortalAccessStatus = "invited" | "active" | "revoked";

/** Row of public.client_portal_access (admin-side reads). */
export type PortalAccess = {
  id: string;
  workspace_id: string;
  company_id: string | null;
  contact_id: string | null;
  email: string;
  user_id: string | null;
  status: PortalAccessStatus;
  invite_token: string;
  created_by: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Row of public.portal_requests joined for the admin overview. */
export type PortalRequestRow = {
  id: string;
  workspace_id: string;
  access_id: string;
  project_id: string;
  task_id: string | null;
  title: string;
  details: string | null;
  created_at: string;
};
