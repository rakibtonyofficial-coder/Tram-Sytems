-- =========================================================
-- PORTAL INVOICE STATUS FIX (2026-12-08)
--
-- Problem (verified live): invoice INV-0002 is an issued,
-- unpaid invoice (EUR 250 total, EUR 0 paid), yet the
-- client-facing surfaces presented it as paid:
--   * the portal invoice list showed a "paid" pill,
--   * the portal overview showed EUR 0 outstanding,
--   * the public invoice page showed the PAID stamp.
-- All three surfaces read the invoice status through the
-- SECURITY DEFINER RPCs below, and every one of them
-- trusted the stored invoices.status flag blindly: the
-- list and the public view pass the flag through verbatim,
-- and the overview only counts invoices whose flag is
-- 'sent' / 'overdue'. The money (paid 0, balance 250)
-- flatly contradicts the flag, and nothing cross-checked
-- the two.
--
-- Fix: derive the EFFECTIVE status from the money inside
-- the RPCs, the single layer all three surfaces share:
--   * an invoice with a positive balance is never 'paid'
--     (it reads 'sent', or 'overdue' once past its due
--     date, whatever the stored flag says);
--   * an invoice is 'paid' only when genuinely settled:
--     total > 0 and balance <= 0;
--   * the overview's outstanding is the sum of positive
--     balances over all issued (non-draft, non-void)
--     invoices, per currency, never merged.
-- Stored invoice data is NOT changed, and the owner-side
-- invoices list (a direct table read) is untouched.
-- Idempotent: CREATE OR REPLACE only.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'id', i.id,
    'number', i.number,
    -- Effective status, derived from the money (see header):
    -- 'paid' only when genuinely settled (total > 0 and
    -- balance <= 0); a positive balance is never 'paid' and
    -- falls back to 'sent' / 'overdue' by due date, whatever
    -- the stored flag says. Draft / void keep their flag.
    'status', CASE
      WHEN i.status IN ('draft', 'void') THEN i.status
      WHEN totals.total_cents > 0
        AND totals.total_cents - totals.paid_cents <= 0 THEN 'paid'
      WHEN i.status = 'paid'
        AND totals.total_cents - totals.paid_cents > 0 THEN
        CASE
          WHEN i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE
            THEN 'overdue'
          ELSE 'sent'
        END
      ELSE i.status
    END,
    'issue_date', i.issue_date,
    'due_date', i.due_date,
    'currency', i.currency,
    'tax_rate', i.tax_rate,
    'notes', i.notes,
    'workspace_name', w.name,
    'company_name', comp.name,
    'contact_name', NULLIF(TRIM(CONCAT_WS(' ', c.first_name, c.last_name)), ''),
    'items', COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'description', it.description,
            'quantity', it.quantity,
            'unit_price_cents', it.unit_price_cents
          )
          ORDER BY it.created_at
        )
        FROM public.invoice_items it
        WHERE it.invoice_id = i.id
      ),
      '[]'::jsonb
    ),
    'payments_total_cents', COALESCE(
      (
        SELECT SUM(p.amount_cents)
        FROM public.payments p
        WHERE p.invoice_id = i.id
      ),
      0
    )
  )
  INTO result
  FROM public.invoices i
  JOIN public.workspaces w ON w.id = i.workspace_id
  LEFT JOIN public.companies comp ON comp.id = i.company_id
  LEFT JOIN public.contacts c ON c.id = i.contact_id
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
  WHERE i.id = p_invoice_id;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_invoice(UUID) TO anon, authenticated;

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

  -- Outstanding balances per currency over issued invoices.
  -- Money-driven (see header): every non-draft, non-void
  -- invoice with a positive computed balance counts toward
  -- outstanding, whatever its stored status flag says; a
  -- genuinely paid invoice has balance 0 and drops out via
  -- the balance_cents > 0 filter below.
  WITH scoped AS (
    SELECT i.id, i.currency, i.due_date, i.tax_rate
    FROM public.invoices i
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
        -- Effective status, derived from the money (see
        -- header): 'paid' only when genuinely settled
        -- (total > 0 and balance <= 0); a positive balance
        -- is never 'paid' and falls back to 'sent' /
        -- 'overdue' by due date, whatever the stored flag
        -- says. Draft / void never reach this list.
        'status', CASE
          WHEN totals.total_cents > 0
            AND totals.total_cents - totals.paid_cents <= 0 THEN 'paid'
          WHEN i.status = 'paid'
            AND totals.total_cents - totals.paid_cents > 0 THEN
            CASE
              WHEN i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE
                THEN 'overdue'
              ELSE 'sent'
            END
          ELSE i.status
        END,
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
