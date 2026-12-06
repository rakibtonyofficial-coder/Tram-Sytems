-- =========================================================
-- TRAM CONTROL — PROJECTS & TASKS DEPTH (spec Modules 04/05)
-- 1. Projects: priority, budget, manager; wider status set.
-- 2. Tasks: wider status set (blocked, cancelled).
-- 3. Time entries: real timer support (started_at /
--    ended_at, minutes nullable while running), billable.
-- 4. New tables: project_milestones, project_templates,
--    project_members, project_files.
-- 5. Private storage bucket 'project-files' with
--    workspace-scoped policies (path: <workspace>/<project>/<file>).
-- =========================================================

-- 1. PROJECTS
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  ADD COLUMN IF NOT EXISTS budget NUMERIC(16, 2),
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BDT',
  ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_status_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_status_check
  CHECK (status IN ('planning', 'not_started', 'active', 'on_hold', 'at_risk', 'completed', 'cancelled', 'archived'));

-- 2. TASKS
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_status_check
  CHECK (status IN ('todo', 'in_progress', 'review', 'blocked', 'done', 'cancelled'));

-- 3. TIME ENTRIES (timer support)
ALTER TABLE public.time_entries
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billable BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.time_entries ALTER COLUMN minutes DROP NOT NULL;
ALTER TABLE public.time_entries DROP CONSTRAINT IF EXISTS time_entries_minutes_check;
ALTER TABLE public.time_entries ADD CONSTRAINT time_entries_minutes_check
  CHECK (minutes IS NULL OR minutes > 0);

-- 4. NEW TABLES
CREATE TABLE IF NOT EXISTS public.project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  position INTEGER NOT NULL DEFAULT 0,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT milestones_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.project_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  -- { "tasks": [{ "title", "description", "priority",
  --               "estimate_minutes", "offset_days" }],
  --   "milestones": [{ "name", "offset_days" }] }
  blueprint JSONB NOT NULL DEFAULT '{"tasks":[],"milestones":[]}'::jsonb,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.project_members (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id),
  CONSTRAINT project_members_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.project_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  task_id UUID,
  name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes BIGINT,
  content_type TEXT,
  uploaded_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT project_files_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE CASCADE,
  CONSTRAINT project_files_task_fk
    FOREIGN KEY (workspace_id, project_id, task_id)
    REFERENCES public.tasks(workspace_id, project_id, id) ON DELETE SET NULL (task_id)
);

-- =========================================================
-- ROW LEVEL SECURITY — same has_workspace_role pattern.
-- =========================================================

ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['project_milestones', 'project_templates', 'project_members', 'project_files']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS crm_select ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_insert ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_update ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_delete ON public.%I', table_name);

    EXECUTE format(
      'CREATE POLICY crm_select ON public.%I
       FOR SELECT TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_insert ON public.%I
       FOR INSERT TO authenticated
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_update ON public.%I
       FOR UPDATE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_delete ON public.%I
       FOR DELETE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))',
      table_name
    );
  END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.project_milestones, public.project_templates, public.project_members, public.project_files
TO authenticated;

-- =========================================================
-- STORAGE — private bucket for project files. Object paths
-- are "<workspace_id>/<project_id>/<filename>", and access
-- requires membership of that workspace.
-- =========================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('project-files', 'project-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS project_files_storage_select ON storage.objects;
DROP POLICY IF EXISTS project_files_storage_insert ON storage.objects;
DROP POLICY IF EXISTS project_files_storage_update ON storage.objects;
DROP POLICY IF EXISTS project_files_storage_delete ON storage.objects;

CREATE POLICY project_files_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-files'
    AND public.has_workspace_role(
      ((string_to_array(name, '/'))[1])::uuid,
      ARRAY['owner', 'admin', 'manager', 'member']::text[]
    )
  );

CREATE POLICY project_files_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'project-files'
    AND public.has_workspace_role(
      ((string_to_array(name, '/'))[1])::uuid,
      ARRAY['owner', 'admin', 'manager', 'member']::text[]
    )
  );

CREATE POLICY project_files_storage_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'project-files'
    AND public.has_workspace_role(
      ((string_to_array(name, '/'))[1])::uuid,
      ARRAY['owner', 'admin', 'manager', 'member']::text[]
    )
  );

CREATE POLICY project_files_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'project-files'
    AND public.has_workspace_role(
      ((string_to_array(name, '/'))[1])::uuid,
      ARRAY['owner', 'admin', 'manager']::text[]
    )
  );
