-- =========================================================
-- WORKSPACE DOCS & FILES — a workspace-level wiki and file
-- library, independent of any single project.
--
-- Run AFTER the CRM foundation (workspaces, companies), the
-- projects/tasks migration (projects), the projects-depth
-- migration (private 'project-files' storage bucket) and
-- the People & Projects migration (crm_set_updated_at).
--
-- Design:
-- - workspace_docs is a self-nesting page tree (parent_id)
--   with Markdown content, in the same spirit as
--   project_docs but scoped to the whole workspace. A doc
--   may optionally point at one project and/or one company;
--   composite (workspace_id, id) foreign keys guarantee the
--   link can never cross a workspace boundary.
-- - workspace_files is the metadata table for the library.
--   Objects live in the EXISTING private 'project-files'
--   bucket under "<workspace_id>/library/<filename>".
-- - Storage policies: NO new policy is needed. The bucket's
--   member policies (20261207003000_projects_depth) key only
--   on the FIRST path segment — the workspace id — via
--   has_workspace_role, so "<workspace_id>/library/..." is
--   covered for workspace members exactly like project
--   paths. The portal storage policies added by
--   20261210110000 require a project UUID as the second
--   segment and return false for "library", so portal users
--   gain no access to the library through them.
-- - RLS follows the project_docs pattern: workspace members
--   (owner/admin/manager/member) read + write; DELETE is
--   restricted to owner/admin/manager. The app archives
--   docs instead of deleting them; file deletion is also
--   role-checked in the server action before the storage
--   object is removed.
-- =========================================================

-- =========================================================
-- 1. WORKSPACE DOCS (wiki)
-- =========================================================

CREATE TABLE IF NOT EXISTS public.workspace_docs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  parent_id UUID,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) > 0),
  icon TEXT,
  content TEXT NOT NULL DEFAULT '',
  project_id UUID,
  company_id UUID,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT workspace_docs_parent_fk
    FOREIGN KEY (workspace_id, parent_id)
    REFERENCES public.workspace_docs(workspace_id, id)
    ON DELETE SET NULL (parent_id),
  CONSTRAINT workspace_docs_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id)
    ON DELETE SET NULL (project_id),
  CONSTRAINT workspace_docs_company_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id)
);

CREATE INDEX IF NOT EXISTS workspace_docs_workspace_parent_idx
  ON public.workspace_docs (workspace_id, parent_id)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS workspace_docs_workspace_title_idx
  ON public.workspace_docs (workspace_id, lower(title));

CREATE INDEX IF NOT EXISTS workspace_docs_project_idx
  ON public.workspace_docs (workspace_id, project_id)
  WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS workspace_docs_company_idx
  ON public.workspace_docs (workspace_id, company_id)
  WHERE company_id IS NOT NULL;

-- =========================================================
-- 2. WORKSPACE FILES (library metadata)
-- =========================================================

CREATE TABLE IF NOT EXISTS public.workspace_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) > 0),
  storage_path TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  mime_type TEXT,
  uploaded_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, storage_path)
);

CREATE INDEX IF NOT EXISTS workspace_files_workspace_created_idx
  ON public.workspace_files (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS workspace_files_workspace_name_idx
  ON public.workspace_files (workspace_id, lower(name));

-- =========================================================
-- UPDATED_AT TRIGGERS — same crm_set_updated_at function
-- the other modules use.
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.workspace_docs;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.workspace_docs
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.workspace_files;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.workspace_files
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- ROW LEVEL SECURITY — project_docs precedent: members
-- read + write, delete restricted to owner/admin/manager.
-- =========================================================

ALTER TABLE public.workspace_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_files ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['workspace_docs', 'workspace_files']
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
ON public.workspace_docs, public.workspace_files
TO authenticated;
