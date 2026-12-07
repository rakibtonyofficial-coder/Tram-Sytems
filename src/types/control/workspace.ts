
export type WorkspaceRole =
  | "owner"
  | "admin"
  | "manager"
  | "member"
  | "client";

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type MemberType = "employee" | "freelancer" | "contractor";

export type WorkspaceMembership = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  created_at: string;
  // People-management fields (migration 20261207007000). Optional:
  // membership queries that predate the migration do not select
  // them, and older rows may not have been read with them yet.
  member_type?: MemberType;
  department_id?: string | null;
  capacity_hours?: number | string;
  hourly_rate_cents?: number | null;
  rate_currency?: string;
};

export type Department = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type WorkspaceContext = {
  userId: string;
  email: string | null;
  workspace: Workspace;
  membership: WorkspaceMembership;
  role: WorkspaceRole;
};

export type WorkspaceInviteStatus = "pending" | "accepted" | "revoked";

export type WorkspaceInvite = {
  id: string;
  workspace_id: string;
  email: string;
  role: Exclude<WorkspaceRole, "owner">;
  token: string;
  status: WorkspaceInviteStatus;
  invited_by: string | null;
  expires_at: string;
  accepted_by: string | null;
  accepted_at: string | null;
  created_at: string;
};
