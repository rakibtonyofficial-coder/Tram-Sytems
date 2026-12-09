-- =========================================================
-- PORTAL UPGRADE — client file upload/download, deliverable
-- approvals, and portal proposals. Run AFTER the client
-- portal migration (20261208003000), the projects-depth
-- migration (project_files + storage bucket) and —
-- optionally — the sales-complete migration (proposals
-- is_template; the proposals RPC feature-detects it).
--
-- Security model (unchanged): portal users are NOT
-- workspace members and never touch internal tables
-- directly. Everything below preserves that:
-- - project_files gains a nullable portal_access_id marker
--   so the admin UI can tell client uploads apart from team
--   uploads. Only the register RPC may set it.
-- - Storage access for portal users is granted through two
--   NEW storage.objects policies whose check is a SECURITY
--   DEFINER helper that resolves the caller's ACTIVE portal
--   access and applies the exact portal project-scoping
--   rule (project's company = access company, where the
--   company falls back to the linked contact's company; or
--   the project bills the access contact via an invoice).
--   Policies are additive (OR), so workspace members keep
--   exactly the access they had. Portal users get SELECT
--   and INSERT only — no UPDATE/DELETE policy, so a client
--   can never modify or remove a file, not even their own.
-- - File ROW registration goes through a SECURITY DEFINER
--   RPC that re-validates scope, the exact
--   <workspace>/<project>/ path prefix and the 10 MB cap,
--   so a client cannot register a row pointing at another
--   client's object even if they guess a path.
-- - Deliverable reviews live in a new table with normal
--   member RLS; portal reads/decisions go through RPCs.
-- - Portal proposals reuse the invoice scoping rule and
--   exclude drafts (and templates, when that column exists).
-- =========================================================

-- =========================================================
-- 1. project_files: client-upload marker
-- =========================================================

ALTER TABLE public.project_files
  ADD COLUMN IF NOT EXISTS portal_access_id UUID
  REFERENCES public.client_portal_access(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS project_files_portal_access_idx
  ON public.project_files(portal_access_id)
  WHERE portal_access_id IS NOT NULL;

-- =========================================================
-- 2. SCOPE HELPERS (SECURITY DEFINER — portal users have no
-- direct SELECT on the underlying tables)
-- =========================================================

-- True when the project belongs to the caller's ACTIVE
-- portal access, using the same scoping rule as
-- get_portal_projects: workspace match AND (project company
-- = effective company OR the project bills the access
-- contact through an invoice).
CREATE OR REPLACE FUNCTION public.portal_project_in_scope(
  p_workspace_id UUID,
  p_project_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
BEGIN
  IF p_workspace_id IS NULL OR p_project_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND OR v_access.workspace_id <> p_workspace_id THEN
    RETURN FALSE;
  END IF;

  v_company_id := v_access.company_id;
  IF v_company_id IS NULL AND v_access.contact_id IS NOT NULL THEN
    SELECT company_id INTO v_company_id
    FROM public.contacts
    WHERE id = v_access.contact_id;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.projects p
    WHERE p.id = p_project_id
      AND p.workspace_id = p_workspace_id
      AND (
        (v_company_id IS NOT NULL AND p.company_id = v_company_id)
        OR (
          v_access.contact_id IS NOT NULL
          AND p.id IN (
            SELECT project_id FROM public.invoices
            WHERE contact_id = v_access.contact_id
              AND project_id IS NOT NULL
          )
        )
      )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.portal_project_in_scope(UUID, UUID)
TO authenticated;

-- Storage-path variant: object names are
-- "<workspace_id>/<project_id>/<filename>". Anything that
-- is not two UUID segments followed by a file name is out
-- of scope, so a malformed path can never raise a cast
-- error inside a policy or leak access.
CREATE OR REPLACE FUNCTION public.portal_storage_path_in_scope(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_parts TEXT[] := string_to_array(COALESCE(p_name, ''), '/');
  v_uuid_pattern TEXT :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
  IF array_length(v_parts, 1) IS NULL OR array_length(v_parts, 1) < 3 THEN
    RETURN FALSE;
  END IF;
  IF v_parts[1] !~ v_uuid_pattern OR v_parts[2] !~ v_uuid_pattern THEN
    RETURN FALSE;
  END IF;
  RETURN public.portal_project_in_scope(v_parts[1]::uuid, v_parts[2]::uuid);
END;
$$;

GRANT EXECUTE ON FUNCTION public.portal_storage_path_in_scope(TEXT)
TO authenticated;

-- =========================================================
-- 3. STORAGE POLICIES — portal read + upload on the private
-- project-files bucket, scoped per project by the helper
-- above. Deliberately NO update/delete policy for portal
-- users.
-- =========================================================

DROP POLICY IF EXISTS portal_files_storage_select ON storage.objects;
CREATE POLICY portal_files_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-files'
    AND public.portal_storage_path_in_scope(name)
  );

DROP POLICY IF EXISTS portal_files_storage_insert ON storage.objects;
CREATE POLICY portal_files_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'project-files'
    AND public.portal_storage_path_in_scope(name)
  );

-- =========================================================
-- 4. PORTAL PROJECT FILES — list (with uploader kind) for a
-- project in scope. Returns NULL when the project is not
-- the client's (same contract as get_portal_project).
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_project_files(p_project_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT public.portal_project_in_scope(v_access.workspace_id, p_project_id) THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'workspace_id', v_access.workspace_id,
    'files', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', f.id,
          'name', f.name,
          'size_bytes', f.size_bytes,
          'content_type', f.content_type,
          'created_at', f.created_at,
          'from_client', f.portal_access_id IS NOT NULL
        )
        ORDER BY f.created_at DESC
      )
      FROM public.project_files f
      WHERE f.project_id = p_project_id
        AND f.workspace_id = v_access.workspace_id
    ), '[]'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_project_files(UUID)
TO authenticated;

-- =========================================================
-- 5. REGISTER PORTAL FILE — called AFTER the object has
-- been uploaded to storage under the caller's own session
-- (the storage INSERT policy above has already scoped the
-- path). Re-validates everything server-side and writes
-- the project_files row with the client marker.
-- =========================================================

CREATE OR REPLACE FUNCTION public.register_portal_project_file(
  p_project_id UUID,
  p_name TEXT,
  p_storage_path TEXT,
  p_size_bytes BIGINT,
  p_content_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_access public.client_portal_access%ROWTYPE;
  v_name TEXT := NULLIF(TRIM(COALESCE(p_name, '')), '');
  v_parts TEXT[] := string_to_array(COALESCE(p_storage_path, ''), '/');
  v_file_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in');
  END IF;

  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_access');
  END IF;

  IF v_name IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'name_required');
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'file_empty');
  END IF;

  -- Same 10 MB cap as the internal upload action.
  IF p_size_bytes > 10485760 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'file_too_large');
  END IF;

  IF NOT public.portal_project_in_scope(v_access.workspace_id, p_project_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'project_not_found');
  END IF;

  -- The object must live exactly under this workspace +
  -- project prefix; a row can never point at another
  -- client's (or another workspace's) object.
  IF array_length(v_parts, 1) IS NULL
     OR array_length(v_parts, 1) < 3
     OR v_parts[1] <> v_access.workspace_id::text
     OR v_parts[2] <> p_project_id::text THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_path');
  END IF;

  INSERT INTO public.project_files (
    workspace_id, project_id, name, storage_path,
    size_bytes, content_type, uploaded_by, portal_access_id
  )
  VALUES (
    v_access.workspace_id,
    p_project_id,
    v_name,
    p_storage_path,
    p_size_bytes,
    NULLIF(TRIM(COALESCE(p_content_type, '')), ''),
    v_user_id,
    v_access.id
  )
  RETURNING id INTO v_file_id;

  RETURN jsonb_build_object('ok', true, 'file_id', v_file_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_portal_project_file(
  UUID, TEXT, TEXT, BIGINT, TEXT
) TO authenticated;

-- =========================================================
-- 6. PORTAL FILE PATH — the storage path for ONE file, only
-- when the file's project is in the caller's scope. The
-- portal download route turns it into a short-lived signed
-- URL; paths are never rendered into portal pages.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_file_path(p_file_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_path TEXT;
BEGIN
  SELECT f.storage_path INTO v_path
  FROM public.project_files f
  WHERE f.id = p_file_id
    AND public.portal_project_in_scope(f.workspace_id, f.project_id);

  RETURN v_path;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_file_path(UUID)
TO authenticated;

-- =========================================================
-- 7. DELIVERABLE REVIEWS — the agency submits work for the
-- client's approval; the client approves or requests
-- changes (with a comment) from the portal.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.deliverable_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  task_id UUID,
  title TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'changes_requested')),
  client_comment TEXT,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_by_access_id UUID REFERENCES public.client_portal_access(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT deliverable_reviews_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT deliverable_reviews_task_fk
    FOREIGN KEY (workspace_id, project_id, task_id)
    REFERENCES public.tasks(workspace_id, project_id, id)
    ON DELETE SET NULL (task_id)
);

CREATE INDEX IF NOT EXISTS deliverable_reviews_project_idx
  ON public.deliverable_reviews(workspace_id, project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS deliverable_reviews_status_idx
  ON public.deliverable_reviews(workspace_id, status);

DROP TRIGGER IF EXISTS set_updated_at ON public.deliverable_reviews;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.deliverable_reviews
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

ALTER TABLE public.deliverable_reviews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS crm_select ON public.deliverable_reviews';
  EXECUTE 'DROP POLICY IF EXISTS crm_insert ON public.deliverable_reviews';
  EXECUTE 'DROP POLICY IF EXISTS crm_update ON public.deliverable_reviews';
  EXECUTE 'DROP POLICY IF EXISTS crm_delete ON public.deliverable_reviews';

  EXECUTE
    'CREATE POLICY crm_select ON public.deliverable_reviews
     FOR SELECT TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY crm_insert ON public.deliverable_reviews
     FOR INSERT TO authenticated
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY crm_update ON public.deliverable_reviews
     FOR UPDATE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
     ))
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY crm_delete ON public.deliverable_reviews
     FOR DELETE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.deliverable_reviews
TO authenticated;

-- =========================================================
-- 8. PORTAL REVIEWS LIST — reviews for one project in
-- scope, newest first. NULL when the project is not the
-- client's.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_project_reviews(p_project_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT public.portal_project_in_scope(v_access.workspace_id, p_project_id) THEN
    RETURN NULL;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'title', r.title,
        'note', r.note,
        'status', r.status,
        'client_comment', r.client_comment,
        'task_id', r.task_id,
        'task_title', t.title,
        'created_at', r.created_at,
        'decided_at', r.decided_at
      )
      ORDER BY r.created_at DESC
    )
    FROM public.deliverable_reviews r
    LEFT JOIN public.tasks t ON t.id = r.task_id
    WHERE r.project_id = p_project_id
      AND r.workspace_id = v_access.workspace_id
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_project_reviews(UUID)
TO authenticated;

-- =========================================================
-- 9. DECIDE PORTAL REVIEW — approve or request changes on
-- a PENDING review of a project in the caller's scope.
-- Records who decided and when, and notifies the workspace
-- owner + admins (same pattern as submit_portal_request).
-- A comment is required when requesting changes.
-- =========================================================

CREATE OR REPLACE FUNCTION public.decide_portal_review(
  p_review_id UUID,
  p_decision TEXT,
  p_comment TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
  v_review public.deliverable_reviews%ROWTYPE;
  v_comment TEXT := NULLIF(TRIM(COALESCE(p_comment, '')), '');
  v_project_name TEXT;
  v_client_label TEXT;
  v_title TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in');
  END IF;

  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_access');
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'decision_invalid');
  END IF;

  IF p_decision = 'changes_requested' AND v_comment IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'comment_required');
  END IF;

  SELECT * INTO v_review
  FROM public.deliverable_reviews r
  WHERE r.id = p_review_id
    AND public.portal_project_in_scope(r.workspace_id, r.project_id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'review_not_found');
  END IF;

  IF v_review.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_decided');
  END IF;

  UPDATE public.deliverable_reviews
  SET status = p_decision,
      client_comment = v_comment,
      decided_by_access_id = v_access.id,
      decided_at = now()
  WHERE id = v_review.id;

  v_company_id := v_access.company_id;
  IF v_company_id IS NULL AND v_access.contact_id IS NOT NULL THEN
    SELECT company_id INTO v_company_id
    FROM public.contacts
    WHERE id = v_access.contact_id;
  END IF;

  SELECT name INTO v_project_name
  FROM public.projects
  WHERE id = v_review.project_id;

  SELECT COALESCE(
    (SELECT name FROM public.companies WHERE id = v_company_id),
    (SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '')
     FROM public.contacts WHERE id = v_access.contact_id),
    v_access.email
  ) INTO v_client_label;

  v_title := CASE p_decision
    WHEN 'approved'
      THEN 'Client approved: ' || v_review.title
    ELSE 'Client requested changes: ' || v_review.title
  END;

  INSERT INTO public.notifications (workspace_id, user_id, type, title, body, link)
  SELECT
    v_review.workspace_id,
    wm.user_id,
    'portal_review',
    v_title,
    v_client_label || ' · ' || COALESCE(v_project_name, ''),
    '/control/projects/' || v_review.project_id::text
  FROM public.workspace_members wm
  WHERE wm.workspace_id = v_review.workspace_id
    AND wm.role IN ('owner', 'admin');

  RETURN jsonb_build_object('ok', true, 'status', p_decision);
END;
$$;

GRANT EXECUTE ON FUNCTION public.decide_portal_review(UUID, TEXT, TEXT)
TO authenticated;

-- =========================================================
-- 10. PORTAL PROPOSALS — non-draft proposals addressed to
-- the client's company/contact, with totals computed the
-- same way as the app's computeProposalTotals (discount on
-- the subtotal first, then tax on the remainder). Proposal
-- templates (is_template, sales-complete migration) are
-- excluded when that column exists; the column is
-- feature-detected so this RPC also works before that
-- migration has been run.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_proposals()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
  v_has_template_col BOOLEAN;
  v_result JSONB;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_company_id := v_access.company_id;
  IF v_company_id IS NULL AND v_access.contact_id IS NOT NULL THEN
    SELECT company_id INTO v_company_id
    FROM public.contacts
    WHERE id = v_access.contact_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'proposals'
      AND column_name = 'is_template'
  ) INTO v_has_template_col;

  EXECUTE format($q$
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY issue_date DESC, created_at DESC), '[]'::jsonb)
    FROM (
      SELECT
        p.issue_date,
        p.created_at,
        jsonb_build_object(
          'id', p.id,
          'number', p.number,
          'title', p.title,
          'status', p.status,
          'issue_date', p.issue_date,
          'expiry_date', p.expiry_date,
          'currency', p.currency,
          'total_cents', totals.total_cents
        ) AS row_obj
      FROM public.proposals p
      CROSS JOIN LATERAL (
        SELECT (
          (s.subtotal - s.discount)
          + ROUND((s.subtotal - s.discount) * p.tax_rate / 100)
        )::bigint AS total_cents
        FROM (
          SELECT
            COALESCE((
              SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
              FROM public.proposal_items it
              WHERE it.proposal_id = p.id
            ), 0) AS subtotal,
            ROUND(
              COALESCE((
                SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
                FROM public.proposal_items it
                WHERE it.proposal_id = p.id
              ), 0) * p.discount_percent / 100
            ) AS discount
        ) s
      ) totals
      WHERE p.workspace_id = $1
        AND p.status <> 'draft'
        %s
        AND (
          ($2 IS NOT NULL AND p.company_id = $2)
          OR ($3 IS NOT NULL AND p.contact_id = $3)
          OR (
            $2 IS NOT NULL
            AND p.company_id IS NULL
            AND p.contact_id IN (
              SELECT id FROM public.contacts WHERE company_id = $2
            )
          )
        )
    ) rows
  $q$, CASE WHEN v_has_template_col THEN 'AND NOT p.is_template' ELSE '' END)
  INTO v_result
  USING v_access.workspace_id, v_company_id, v_access.contact_id;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_proposals()
TO authenticated;

-- =========================================================
-- END PORTAL UPGRADE
-- =========================================================
