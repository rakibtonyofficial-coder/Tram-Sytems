-- =========================================================
-- CLIENT PORTAL — per-client logins for CRM companies /
-- contacts. Run AFTER the team + invoicing + projects-depth
-- migrations (reuses the has_workspace_role RLS pattern and
-- crm_set_updated_at).
--
-- Design:
-- - client_portal_access is the ONLY link between an auth
--   user and a client (company and/or contact). Portal users
--   are NOT workspace members and never touch internal
--   tables: every portal read/write goes through the
--   SECURITY DEFINER RPCs below, each of which resolves the
--   caller's ACTIVE access row from auth.uid() and scopes
--   every query to that client.
-- - Invite flow mirrors workspace_invites: an owner/admin/
--   manager creates an access row (status 'invited') and
--   shares /portal/join/<token> manually (no email is sent).
--   accept_portal_invite verifies the signed-in user's email
--   against the invite email before activating the row.
-- - Client scoping (identical to the admin company page):
--   projects via projects.company_id; invoices via
--   company_id, OR the linked contact, OR a contact of the
--   company when the invoice itself has no company set.
--   A contact-only access falls back to the contact's own
--   company, and to projects billed to that contact.
-- - Draft and void invoices are never exposed to clients:
--   a draft has not been issued yet.
-- =========================================================

-- 1. CLIENT PORTAL ACCESS
CREATE TABLE IF NOT EXISTS public.client_portal_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  company_id UUID,
  contact_id UUID,
  email TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited', 'active', 'revoked')),
  invite_token TEXT NOT NULL UNIQUE DEFAULT (gen_random_uuid()::text),
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT portal_access_client_required
    CHECK (company_id IS NOT NULL OR contact_id IS NOT NULL),
  CONSTRAINT portal_access_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id),
  CONSTRAINT portal_access_contact_workspace_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id)
    ON DELETE SET NULL (contact_id)
);

CREATE INDEX IF NOT EXISTS portal_access_workspace_idx
  ON public.client_portal_access(workspace_id);

CREATE INDEX IF NOT EXISTS portal_access_user_idx
  ON public.client_portal_access(user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS portal_access_email_idx
  ON public.client_portal_access(workspace_id, lower(email));

DROP TRIGGER IF EXISTS set_updated_at ON public.client_portal_access;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.client_portal_access
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- 2. PORTAL REQUESTS (a request also becomes a real task —
-- see submit_portal_request; this table is the client's
-- own view of what they asked for)
CREATE TABLE IF NOT EXISTS public.portal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  access_id UUID NOT NULL REFERENCES public.client_portal_access(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  task_id UUID,
  title TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT portal_requests_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT portal_requests_task_fk
    FOREIGN KEY (workspace_id, project_id, task_id)
    REFERENCES public.tasks(workspace_id, project_id, id)
    ON DELETE SET NULL (task_id)
);

CREATE INDEX IF NOT EXISTS portal_requests_workspace_idx
  ON public.portal_requests(workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS portal_requests_access_idx
  ON public.portal_requests(access_id, created_at DESC);

-- =========================================================
-- ROW LEVEL SECURITY
-- - client_portal_access: owner / admin / manager manage
--   rows in their workspace (all four operations). Portal
--   users get NO direct access — they use the RPCs.
-- - portal_requests: internal roles may SELECT rows in
--   their workspace; inserts happen only inside the
--   SECURITY DEFINER submit RPC.
-- =========================================================

ALTER TABLE public.client_portal_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS portal_access_select ON public.client_portal_access';
  EXECUTE 'DROP POLICY IF EXISTS portal_access_insert ON public.client_portal_access';
  EXECUTE 'DROP POLICY IF EXISTS portal_access_update ON public.client_portal_access';
  EXECUTE 'DROP POLICY IF EXISTS portal_access_delete ON public.client_portal_access';

  EXECUTE
    'CREATE POLICY portal_access_select ON public.client_portal_access
     FOR SELECT TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY portal_access_insert ON public.client_portal_access
     FOR INSERT TO authenticated
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY portal_access_update ON public.client_portal_access
     FOR UPDATE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY portal_access_delete ON public.client_portal_access
     FOR DELETE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';

  EXECUTE 'DROP POLICY IF EXISTS portal_requests_select ON public.portal_requests';

  EXECUTE
    'CREATE POLICY portal_requests_select ON public.portal_requests
     FOR SELECT TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
     ))';
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.client_portal_access
TO authenticated;

GRANT SELECT
ON public.portal_requests
TO authenticated;

-- =========================================================
-- INTERNAL HELPER — the caller's ACTIVE access row id.
-- SECURITY DEFINER because portal users have no direct
-- SELECT on client_portal_access. Returns NULL when the
-- caller has no active access. If a user was invited by
-- several workspaces, the most recently accepted row wins
-- (the portal is single-workspace per session in v1).
-- =========================================================

CREATE OR REPLACE FUNCTION public.portal_active_access_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT id
  FROM public.client_portal_access
  WHERE user_id = auth.uid()
    AND status = 'active'
  ORDER BY accepted_at DESC NULLS LAST, created_at DESC
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.portal_active_access_id() TO authenticated;

-- =========================================================
-- INVITE PREVIEW — the only thing the public /portal/join
-- page may see before accepting: workspace + client names
-- and the invite status. The invited email is never
-- exposed. NULL for unknown tokens.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_invite_preview(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_workspace_name TEXT;
  v_company_name TEXT;
  v_contact_name TEXT;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE invite_token = p_token;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT name INTO v_workspace_name
  FROM public.workspaces
  WHERE id = v_access.workspace_id;

  SELECT name INTO v_company_name
  FROM public.companies
  WHERE id = v_access.company_id;

  SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '')
  INTO v_contact_name
  FROM public.contacts
  WHERE id = v_access.contact_id;

  RETURN jsonb_build_object(
    'workspace_name', v_workspace_name,
    'company_name', v_company_name,
    'contact_name', v_contact_name,
    'status', v_access.status
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_invite_preview(TEXT) TO anon, authenticated;

-- =========================================================
-- ACCEPT INVITE — signed-in users only. Mirrors
-- accept_workspace_invite: the invite email is verified
-- against the caller's own auth email (read from
-- auth.users inside the definer; it cannot be spoofed).
-- =========================================================

CREATE OR REPLACE FUNCTION public.accept_portal_invite(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_access public.client_portal_access%ROWTYPE;
  v_workspace_name TEXT;
  v_company_name TEXT;
  v_contact_name TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in');
  END IF;

  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE invite_token = p_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_access.status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'revoked');
  END IF;

  IF v_access.status = 'active' THEN
    IF v_access.user_id = v_user_id THEN
      RETURN jsonb_build_object('ok', true, 'already', true);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;

  IF v_user_email IS NULL
     OR lower(v_user_email) <> lower(v_access.email) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'email_mismatch');
  END IF;

  UPDATE public.client_portal_access
  SET user_id = v_user_id,
      status = 'active',
      accepted_at = now()
  WHERE id = v_access.id;

  SELECT name INTO v_workspace_name
  FROM public.workspaces
  WHERE id = v_access.workspace_id;

  SELECT name INTO v_company_name
  FROM public.companies
  WHERE id = v_access.company_id;

  SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '')
  INTO v_contact_name
  FROM public.contacts
  WHERE id = v_access.contact_id;

  RETURN jsonb_build_object(
    'ok', true,
    'workspace_name', v_workspace_name,
    'company_name', v_company_name,
    'contact_name', v_contact_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_portal_invite(TEXT) TO authenticated;

-- =========================================================
-- PORTAL OVERVIEW — identity + headline numbers for the
-- signed-in client. NULL when the caller has no active
-- access. Balances are returned per currency and are
-- NEVER merged across currencies.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
  v_workspace_name TEXT;
  v_company_name TEXT;
  v_contact_name TEXT;
  v_active_projects INTEGER;
  v_open_requests INTEGER;
  v_balances JSONB;
  v_next_due DATE;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Effective company: the access row's company, else the
  -- linked contact's company.
  v_company_id := v_access.company_id;
  IF v_company_id IS NULL AND v_access.contact_id IS NOT NULL THEN
    SELECT company_id INTO v_company_id
    FROM public.contacts
    WHERE id = v_access.contact_id;
  END IF;

  SELECT name INTO v_workspace_name
  FROM public.workspaces
  WHERE id = v_access.workspace_id;

  SELECT name INTO v_company_name
  FROM public.companies
  WHERE id = v_company_id;

  SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '')
  INTO v_contact_name
  FROM public.contacts
  WHERE id = v_access.contact_id;

  SELECT COUNT(*) INTO v_active_projects
  FROM public.projects p
  WHERE p.workspace_id = v_access.workspace_id
    AND p.status IN ('planning', 'not_started', 'active', 'on_hold', 'at_risk')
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
    );

  SELECT COUNT(*) INTO v_open_requests
  FROM public.portal_requests r
  LEFT JOIN public.tasks t ON t.id = r.task_id
  WHERE r.access_id = v_access.id
    AND (t.id IS NULL OR t.status NOT IN ('done', 'cancelled'));

  -- Outstanding balances per currency over issued, unpaid
  -- invoices (sent / overdue with a positive balance).
  WITH scoped AS (
    SELECT i.id, i.currency, i.due_date, i.tax_rate
    FROM public.invoices i
    WHERE i.workspace_id = v_access.workspace_id
      AND i.status IN ('sent', 'overdue')
      AND (
        (v_company_id IS NOT NULL AND i.company_id = v_company_id)
        OR (v_access.contact_id IS NOT NULL AND i.contact_id = v_access.contact_id)
        OR (
          v_company_id IS NOT NULL
          AND i.company_id IS NULL
          AND i.contact_id IN (
            SELECT id FROM public.contacts WHERE company_id = v_company_id
          )
        )
      )
  ),
  totals AS (
    SELECT
      s.id,
      s.currency,
      s.due_date,
      (
        COALESCE((
          SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
          FROM public.invoice_items it
          WHERE it.invoice_id = s.id
        ), 0)
        + ROUND(
            COALESCE((
              SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
              FROM public.invoice_items it
              WHERE it.invoice_id = s.id
            ), 0) * s.tax_rate / 100
          )
        - COALESCE((
            SELECT SUM(p.amount_cents)
            FROM public.payments p
            WHERE p.invoice_id = s.id
          ), 0)
      )::bigint AS balance_cents
    FROM scoped s
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('currency', pc.currency, 'balance_cents', pc.bal)
        ORDER BY pc.currency
      )
      FROM (
        SELECT currency, SUM(balance_cents) AS bal
        FROM totals
        WHERE balance_cents > 0
        GROUP BY currency
      ) pc
    ), '[]'::jsonb),
    (SELECT MIN(due_date) FROM totals WHERE balance_cents > 0)
  INTO v_balances, v_next_due;

  RETURN jsonb_build_object(
    'workspace_name', v_workspace_name,
    'company_name', v_company_name,
    'contact_name', v_contact_name,
    'email', v_access.email,
    'active_projects', v_active_projects,
    'open_requests', v_open_requests,
    'outstanding', v_balances,
    'next_due_date', v_next_due
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_overview() TO authenticated;

-- =========================================================
-- PORTAL PROJECTS — the client's projects with real
-- progress (done / total tasks, cancelled excluded,
-- subtasks included — same rule as the internal app).
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_projects()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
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

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      p.created_at,
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'status', p.status,
        'due_date', p.due_date,
        'manager_name', (
          SELECT NULLIF(TRIM(pr.full_name), '')
          FROM public.profiles pr
          WHERE pr.id = p.manager_id
        ),
        'tasks_total', (
          SELECT COUNT(*) FROM public.tasks t
          WHERE t.project_id = p.id AND t.status <> 'cancelled'
        ),
        'tasks_done', (
          SELECT COUNT(*) FROM public.tasks t
          WHERE t.project_id = p.id AND t.status = 'done'
        )
      ) AS row_obj
    FROM public.projects p
    WHERE p.workspace_id = v_access.workspace_id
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
  ) rows;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_projects() TO authenticated;

-- =========================================================
-- PORTAL PROJECT DETAIL — one project that must belong to
-- the client: details + milestones + task titles/statuses
-- + file METADATA only (no storage paths, no download
-- URLs in v1). NULL when not found / not the client's.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_project(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
  v_project public.projects%ROWTYPE;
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

  SELECT * INTO v_project
  FROM public.projects p
  WHERE p.id = p_id
    AND p.workspace_id = v_access.workspace_id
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
    );

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', v_project.id,
    'name', v_project.name,
    'description', v_project.description,
    'status', v_project.status,
    'start_date', v_project.start_date,
    'due_date', v_project.due_date,
    'manager_name', (
      SELECT NULLIF(TRIM(pr.full_name), '')
      FROM public.profiles pr
      WHERE pr.id = v_project.manager_id
    ),
    'tasks_total', (
      SELECT COUNT(*) FROM public.tasks t
      WHERE t.project_id = v_project.id AND t.status <> 'cancelled'
    ),
    'tasks_done', (
      SELECT COUNT(*) FROM public.tasks t
      WHERE t.project_id = v_project.id AND t.status = 'done'
    ),
    'milestones', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'name', m.name,
          'due_date', m.due_date,
          'completed', m.completed_at IS NOT NULL
        )
        ORDER BY m.position, m.due_date NULLS LAST, m.created_at
      )
      FROM public.project_milestones m
      WHERE m.project_id = v_project.id
    ), '[]'::jsonb),
    'tasks', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'title', t.title,
          'status', t.status,
          'due_date', t.due_date,
          'is_subtask', t.parent_id IS NOT NULL
        )
        ORDER BY t.position, t.created_at
      )
      FROM public.tasks t
      WHERE t.project_id = v_project.id
        AND t.status <> 'cancelled'
    ), '[]'::jsonb),
    'files', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', f.id,
          'name', f.name,
          'size_bytes', f.size_bytes,
          'created_at', f.created_at
        )
        ORDER BY f.created_at DESC
      )
      FROM public.project_files f
      WHERE f.project_id = v_project.id
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_project(UUID) TO authenticated;

-- =========================================================
-- PORTAL INVOICES — issued invoices only (draft / void are
-- never exposed). Totals replicate the app's
-- computeInvoiceTotals: per-line ROUND(quantity * price),
-- tax = ROUND(subtotal * tax_rate / 100).
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_invoices()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_company_id UUID;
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

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY issue_date DESC, created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      i.issue_date,
      i.created_at,
      jsonb_build_object(
        'id', i.id,
        'number', i.number,
        'status', i.status,
        'issue_date', i.issue_date,
        'due_date', i.due_date,
        'currency', i.currency,
        'total_cents', totals.total_cents,
        'paid_cents', totals.paid_cents,
        'balance_cents', totals.total_cents - totals.paid_cents
      ) AS row_obj
    FROM public.invoices i
    CROSS JOIN LATERAL (
      SELECT
        (
          COALESCE((
            SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
            FROM public.invoice_items it
            WHERE it.invoice_id = i.id
          ), 0)
          + ROUND(
              COALESCE((
                SELECT SUM(ROUND(it.quantity * it.unit_price_cents))
                FROM public.invoice_items it
                WHERE it.invoice_id = i.id
              ), 0) * i.tax_rate / 100
            )
        )::bigint AS total_cents,
        COALESCE((
          SELECT SUM(p.amount_cents)
          FROM public.payments p
          WHERE p.invoice_id = i.id
        ), 0)::bigint AS paid_cents
    ) totals
    WHERE i.workspace_id = v_access.workspace_id
      AND i.status NOT IN ('draft', 'void')
      AND (
        (v_company_id IS NOT NULL AND i.company_id = v_company_id)
        OR (v_access.contact_id IS NOT NULL AND i.contact_id = v_access.contact_id)
        OR (
          v_company_id IS NOT NULL
          AND i.company_id IS NULL
          AND i.contact_id IN (
            SELECT id FROM public.contacts WHERE company_id = v_company_id
          )
        )
      )
  ) rows;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_invoices() TO authenticated;

-- =========================================================
-- PORTAL REQUESTS — the client's own requests with the
-- live status of the task each request created.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_portal_requests()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_access public.client_portal_access%ROWTYPE;
  v_result JSONB;
BEGIN
  SELECT * INTO v_access
  FROM public.client_portal_access
  WHERE id = public.portal_active_access_id();

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      r.created_at,
      jsonb_build_object(
        'id', r.id,
        'title', r.title,
        'details', r.details,
        'project_id', r.project_id,
        'project_name', p.name,
        'task_status', t.status,
        'created_at', r.created_at
      ) AS row_obj
    FROM public.portal_requests r
    JOIN public.projects p ON p.id = r.project_id
    LEFT JOIN public.tasks t ON t.id = r.task_id
    WHERE r.access_id = v_access.id
  ) rows;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_portal_requests() TO authenticated;

-- =========================================================
-- SUBMIT REQUEST — atomic: validates the project belongs
-- to the client, writes the portal_requests row, creates
-- the REAL task the team will work on (status 'todo',
-- created_by = the portal user), links them, and notifies
-- the workspace owner + admins.
-- =========================================================

CREATE OR REPLACE FUNCTION public.submit_portal_request(
  p_project_id UUID,
  p_title TEXT,
  p_details TEXT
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
  v_project public.projects%ROWTYPE;
  v_title TEXT := NULLIF(TRIM(COALESCE(p_title, '')), '');
  v_details TEXT := NULLIF(TRIM(COALESCE(p_details, '')), '');
  v_task_id UUID;
  v_request_id UUID;
  v_client_label TEXT;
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

  IF v_title IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'title_required');
  END IF;

  v_company_id := v_access.company_id;
  IF v_company_id IS NULL AND v_access.contact_id IS NOT NULL THEN
    SELECT company_id INTO v_company_id
    FROM public.contacts
    WHERE id = v_access.contact_id;
  END IF;

  SELECT * INTO v_project
  FROM public.projects p
  WHERE p.id = p_project_id
    AND p.workspace_id = v_access.workspace_id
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
    );

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'project_not_found');
  END IF;

  INSERT INTO public.tasks (
    workspace_id, project_id, title, description, status, created_by
  )
  VALUES (
    v_access.workspace_id,
    v_project.id,
    v_title,
    TRIM(BOTH FROM COALESCE(v_details, '') || E'\n\n[Client portal request]'),
    'todo',
    v_user_id
  )
  RETURNING id INTO v_task_id;

  INSERT INTO public.portal_requests (
    workspace_id, access_id, project_id, task_id, title, details
  )
  VALUES (
    v_access.workspace_id,
    v_access.id,
    v_project.id,
    v_task_id,
    v_title,
    v_details
  )
  RETURNING id INTO v_request_id;

  SELECT COALESCE(
    (SELECT name FROM public.companies WHERE id = v_company_id),
    (SELECT NULLIF(TRIM(CONCAT_WS(' ', first_name, last_name)), '')
     FROM public.contacts WHERE id = v_access.contact_id),
    v_access.email
  ) INTO v_client_label;

  INSERT INTO public.notifications (workspace_id, user_id, type, title, body, link)
  SELECT
    v_access.workspace_id,
    wm.user_id,
    'portal_request',
    'New client request: ' || v_title,
    v_client_label || ' · ' || v_project.name,
    '/control/projects/' || v_project.id::text
  FROM public.workspace_members wm
  WHERE wm.workspace_id = v_access.workspace_id
    AND wm.role IN ('owner', 'admin');

  RETURN jsonb_build_object('ok', true, 'request_id', v_request_id, 'task_id', v_task_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_portal_request(UUID, TEXT, TEXT) TO authenticated;

-- =========================================================
-- END CLIENT PORTAL
-- =========================================================
