-- =========================================================
-- BRAND YOU BRAIN — PEOPLE & PROJECTS DEPTH
-- Run AFTER the team + projects depth migrations (reuses the
-- has_workspace_role RLS pattern, workspace_members, and the
-- crm_set_updated_at trigger function).
--
-- 1. departments: named groups inside a workspace.
-- 2. workspace_members gains people-management fields:
--    member_type (employee / freelancer / contractor),
--    department link, weekly capacity, hourly rate.
-- 3. project_docs: Notion-style documents per project.
-- 4. tasks.estimate_minutes — already created by the original
--    projects migration; the ADD below is an idempotent
--    safety net for older databases.
--
-- RLS choices (following the project_files / tags precedent):
-- - SELECT / INSERT / UPDATE: any internal workspace role
--   (owner, admin, manager, member).
-- - DELETE: owner / admin / manager only.
-- - workspace_members edits from the People pages are gated
--   to owner / admin / manager in the server actions; the
--   additive UPDATE policy below gives managers the database
--   access those actions need (the team migration only
--   granted owner / admin). Role changes stay owner / admin
--   in the Team actions.
-- =========================================================

-- 1. DEPARTMENTS
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS departments_workspace_name_idx
  ON public.departments (workspace_id, lower(name));

CREATE INDEX IF NOT EXISTS departments_workspace_idx
  ON public.departments (workspace_id);

-- 2. WORKSPACE_MEMBERS PEOPLE FIELDS
ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS member_type TEXT NOT NULL DEFAULT 'employee'
    CHECK (member_type IN ('employee', 'freelancer', 'contractor')),
  ADD COLUMN IF NOT EXISTS department_id UUID
    REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS capacity_hours NUMERIC NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS hourly_rate_cents INTEGER,
  ADD COLUMN IF NOT EXISTS rate_currency TEXT NOT NULL DEFAULT 'BDT';

-- 3. PROJECT DOCS
CREATE TABLE IF NOT EXISTS public.project_docs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT project_docs_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS project_docs_project_idx
  ON public.project_docs (workspace_id, project_id);

-- 4. TASKS ESTIMATE (idempotent safety net — see header)
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS estimate_minutes INTEGER
    CHECK (estimate_minutes IS NULL OR estimate_minutes >= 0);

-- =========================================================
-- UPDATED_AT TRIGGERS — same crm_set_updated_at function
-- the other modules use.
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.departments;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.project_docs;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.project_docs
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- ROW LEVEL SECURITY — project_files / tags precedent:
-- members read + write, delete restricted to
-- owner / admin / manager.
-- =========================================================

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_docs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['departments', 'project_docs']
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
ON public.departments, public.project_docs
TO authenticated;

-- =========================================================
-- WORKSPACE_MEMBERS: additive UPDATE policy so managers can
-- save the People profile fields (member type, department,
-- capacity, rate) through the gated server actions. The
-- team migration's owner/admin policies are never touched;
-- pg_policies is checked first so re-runs stay clean.
-- =========================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'workspace_members'
      AND policyname = 'members_update_by_managers'
  ) THEN
    EXECUTE
      'CREATE POLICY members_update_by_managers ON public.workspace_members
       FOR UPDATE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))';
  END IF;
END;
$$;

-- =========================================================
-- END PEOPLE & PROJECTS DEPTH
-- =========================================================
