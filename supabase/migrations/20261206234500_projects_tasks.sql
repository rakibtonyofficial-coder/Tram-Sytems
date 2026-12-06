-- =========================================================
-- TRAM CONTROL — PROJECTS & TASKS (ClickUp-grade delivery layer)
-- Run AFTER the CRM foundation migration (reuses crm_set_updated_at
-- and the has_workspace_role RLS pattern).
-- =========================================================

-- 1. PROJECTS
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  company_id UUID,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'planning'
    CHECK (status IN ('planning', 'active', 'on_hold', 'completed', 'archived')),
  start_date DATE,
  due_date DATE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT projects_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id)
);

-- 2. TASKS (subtasks = a task with parent_id set)
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  parent_id UUID,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  start_date DATE,
  due_date DATE,
  estimate_minutes INTEGER CHECK (estimate_minutes IS NULL OR estimate_minutes >= 0),
  position INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, project_id, id),
  CONSTRAINT tasks_project_workspace_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT tasks_parent_workspace_fk
    FOREIGN KEY (workspace_id, project_id, parent_id)
    REFERENCES public.tasks(workspace_id, project_id, id)
    ON DELETE CASCADE
);

-- 3. TASK COMMENTS
CREATE TABLE IF NOT EXISTS public.task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL,
  body TEXT NOT NULL,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT task_comments_task_fk
    FOREIGN KEY (workspace_id, task_id)
    REFERENCES public.tasks(workspace_id, id)
    ON DELETE CASCADE
);

-- 4. TIME ENTRIES
CREATE TABLE IF NOT EXISTS public.time_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL CHECK (minutes > 0),
  note TEXT,
  logged_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT time_entries_task_fk
    FOREIGN KEY (workspace_id, task_id)
    REFERENCES public.tasks(workspace_id, id)
    ON DELETE CASCADE
);

-- 5. TASK DEPENDENCIES (task_id is blocked by depends_on_task_id)
CREATE TABLE IF NOT EXISTS public.task_dependencies (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL,
  depends_on_task_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id),
  CONSTRAINT task_dep_task_fk
    FOREIGN KEY (workspace_id, task_id)
    REFERENCES public.tasks(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT task_dep_depends_fk
    FOREIGN KEY (workspace_id, depends_on_task_id)
    REFERENCES public.tasks(workspace_id, id)
    ON DELETE CASCADE
);

-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS projects_workspace_idx
  ON public.projects(workspace_id, status);

CREATE INDEX IF NOT EXISTS projects_company_idx
  ON public.projects(workspace_id, company_id);

CREATE INDEX IF NOT EXISTS tasks_workspace_idx
  ON public.tasks(workspace_id);

CREATE INDEX IF NOT EXISTS tasks_project_status_idx
  ON public.tasks(workspace_id, project_id, status, position);

CREATE INDEX IF NOT EXISTS tasks_assigned_due_idx
  ON public.tasks(workspace_id, assigned_to, due_date)
  WHERE status <> 'done';

CREATE INDEX IF NOT EXISTS tasks_parent_idx
  ON public.tasks(parent_id)
  WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS task_comments_task_idx
  ON public.task_comments(workspace_id, task_id, created_at);

CREATE INDEX IF NOT EXISTS time_entries_task_idx
  ON public.time_entries(workspace_id, task_id);

-- =========================================================
-- UPDATED_AT TRIGGERS (reuses the CRM foundation function)
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.projects;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.tasks;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- Keep completed_at in sync with status on tasks.
CREATE OR REPLACE FUNCTION public.tasks_sync_completed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done') THEN
    NEW.completed_at = now();
  ELSIF NEW.status <> 'done' THEN
    NEW.completed_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tasks_completed_at_sync ON public.tasks;
CREATE TRIGGER tasks_completed_at_sync
  BEFORE UPDATE OF status ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.tasks_sync_completed_at();

-- =========================================================
-- ROW LEVEL SECURITY — same pattern as the CRM foundation:
-- internal roles only (owner, admin, manager, member);
-- client-role accounts are excluded.
-- =========================================================

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_dependencies ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'projects',
    'tasks',
    'task_comments',
    'time_entries',
    'task_dependencies'
  ]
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
ON public.projects,
   public.tasks,
   public.task_comments,
   public.time_entries,
   public.task_dependencies
TO authenticated;

-- =========================================================
-- END PROJECTS & TASKS
-- =========================================================
