export type WorkspaceDoc = {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  title: string;
  icon: string | null;
  content: string;
  project_id: string | null;
  company_id: string | null;
  created_by: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkspaceFile = {
  id: string;
  workspace_id: string;
  name: string;
  storage_path: string;
  size_bytes: number;
  mime_type: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
};

export type WorkspaceDocOption = {
  id: string;
  name: string;
};
