-- Targeted indexes for the highest-traffic workspace list queries.
-- Keep every index workspace-scoped so RLS-filtered queries can use it.

CREATE INDEX IF NOT EXISTS contacts_workspace_created_idx
  ON public.contacts (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS contacts_workspace_active_created_idx
  ON public.contacts (workspace_id, created_at DESC)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS projects_workspace_created_idx
  ON public.projects (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS tasks_workspace_root_project_status_idx
  ON public.tasks (workspace_id, project_id, status)
  WHERE parent_id IS NULL;

CREATE INDEX IF NOT EXISTS companies_workspace_name_idx
  ON public.companies (workspace_id, name);

CREATE INDEX IF NOT EXISTS project_templates_workspace_created_idx
  ON public.project_templates (workspace_id, created_at DESC);
