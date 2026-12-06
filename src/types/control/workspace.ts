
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

export type WorkspaceMembership = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  created_at: string;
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
