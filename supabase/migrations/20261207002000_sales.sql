-- =========================================================
-- TRAM CONTROL — SALES (spec Module 03)
-- 1. Pipelines: archive support. Stages: colour.
-- 2. Deals: priority, source, lost reason.
-- 3. Proposals + proposal items, with a public read/respond
--    surface (mirrors the invoicing public RPC pattern).
-- 4. Sales targets (monthly) for forecasting.
-- All additive; nothing existing is changed or removed.
-- =========================================================

-- 1. PIPELINES / STAGES / DEALS
ALTER TABLE public.pipelines
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE public.pipeline_stages
  ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT 'purple'
    CHECK (color IN ('purple', 'green', 'amber', 'red', 'neutral'));

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high')),
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS lost_reason TEXT;

-- 2. PROPOSALS
CREATE TABLE IF NOT EXISTS public.proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  contact_id UUID,
  company_id UUID,
  deal_id UUID,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired')),
  currency TEXT NOT NULL DEFAULT 'BDT',
  tax_rate NUMERIC(6, 3) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  discount_percent NUMERIC(6, 3) NOT NULL DEFAULT 0
    CHECK (discount_percent >= 0 AND discount_percent <= 100),
  terms TEXT,
  notes TEXT,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  sent_at TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT proposals_contact_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id) ON DELETE SET NULL (contact_id),
  CONSTRAINT proposals_company_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id) ON DELETE SET NULL (company_id),
  CONSTRAINT proposals_deal_fk
    FOREIGN KEY (workspace_id, deal_id)
    REFERENCES public.deals(workspace_id, id) ON DELETE SET NULL (deal_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS proposals_workspace_number_idx
  ON public.proposals (workspace_id, number);

CREATE TABLE IF NOT EXISTS public.proposal_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  proposal_id UUID NOT NULL,
  product_id UUID,
  name TEXT NOT NULL,
  description TEXT,
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (unit_price_cents >= 0),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT proposal_items_proposal_fk
    FOREIGN KEY (workspace_id, proposal_id)
    REFERENCES public.proposals(workspace_id, id) ON DELETE CASCADE,
  CONSTRAINT proposal_items_product_fk
    FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.products(workspace_id, id) ON DELETE SET NULL (product_id)
);

CREATE INDEX IF NOT EXISTS proposal_items_proposal_idx
  ON public.proposal_items (workspace_id, proposal_id, position);

-- 3. SALES TARGETS (one row per workspace per month: 'YYYY-MM')
CREATE TABLE IF NOT EXISTS public.sales_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  month TEXT NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  amount NUMERIC(16, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'BDT',
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, month)
);

-- =========================================================
-- ROW LEVEL SECURITY — same has_workspace_role pattern.
-- =========================================================

ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['proposals', 'proposal_items', 'sales_targets']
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
ON public.proposals, public.proposal_items, public.sales_targets
TO authenticated;

-- =========================================================
-- PUBLIC PROPOSAL SURFACE (security definer, mirrors the
-- public invoice RPC). Opening a 'sent' proposal marks it
-- 'viewed' — that is exactly what happened.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_public_proposal(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  UPDATE public.proposals
  SET status = 'viewed', updated_at = now()
  WHERE id = p_id AND status = 'sent';

  SELECT jsonb_build_object(
    'id', p.id,
    'number', p.number,
    'title', p.title,
    'status', p.status,
    'currency', p.currency,
    'tax_rate', p.tax_rate,
    'discount_percent', p.discount_percent,
    'terms', p.terms,
    'notes', p.notes,
    'issue_date', p.issue_date,
    'expiry_date', p.expiry_date,
    'workspace_name', w.name,
    'contact_name', CASE WHEN c.id IS NULL THEN NULL
      ELSE trim(c.first_name || ' ' || coalesce(c.last_name, '')) END,
    'company_name', co.name,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', i.name,
        'description', i.description,
        'quantity', i.quantity,
        'unit_price_cents', i.unit_price_cents
      ) ORDER BY i.position, i.created_at)
      FROM public.proposal_items i
      WHERE i.proposal_id = p.id
    ), '[]'::jsonb)
  )
  INTO result
  FROM public.proposals p
  JOIN public.workspaces w ON w.id = p.workspace_id
  LEFT JOIN public.contacts c ON c.id = p.contact_id
  LEFT JOIN public.companies co ON co.id = p.company_id
  WHERE p.id = p_id
    AND p.status IN ('sent', 'viewed', 'accepted', 'rejected', 'expired');

  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_to_proposal(p_id UUID, p_accept BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_status TEXT;
BEGIN
  SELECT status INTO current_status
  FROM public.proposals WHERE id = p_id;

  IF current_status IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF current_status NOT IN ('sent', 'viewed') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_open');
  END IF;

  UPDATE public.proposals
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
      responded_at = now(),
      updated_at = now()
  WHERE id = p_id;

  RETURN jsonb_build_object('ok', true, 'status',
    CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_proposal(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_proposal(UUID, BOOLEAN) TO anon, authenticated;
