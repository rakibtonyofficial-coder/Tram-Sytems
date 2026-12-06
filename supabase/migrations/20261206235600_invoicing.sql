-- =========================================================
-- TRAM CONTROL — INVOICING (Products, Invoices, Payments)
-- Run AFTER the CRM foundation + projects migrations (reuses
-- crm_set_updated_at and the has_workspace_role RLS pattern).
-- All money is stored as integer cents; currency defaults to USD.
-- =========================================================

-- 1. PRODUCTS
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

-- 2. INVOICES
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  company_id UUID,
  contact_id UUID,
  number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'paid', 'overdue', 'void')),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  notes TEXT,
  tax_rate NUMERIC NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT invoices_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id),
  CONSTRAINT invoices_contact_workspace_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id)
    ON DELETE SET NULL (contact_id)
);

-- 3. INVOICE ITEMS
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL,
  product_id UUID,
  description TEXT NOT NULL,
  quantity NUMERIC NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (unit_price_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT invoice_items_invoice_fk
    FOREIGN KEY (workspace_id, invoice_id)
    REFERENCES public.invoices(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT invoice_items_product_fk
    FOREIGN KEY (workspace_id, product_id)
    REFERENCES public.products(workspace_id, id)
    ON DELETE SET NULL (product_id)
);

-- 4. PAYMENTS
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  method TEXT NOT NULL DEFAULT 'manual',
  reference TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payments_invoice_fk
    FOREIGN KEY (workspace_id, invoice_id)
    REFERENCES public.invoices(workspace_id, id)
    ON DELETE CASCADE
);

-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS products_workspace_idx
  ON public.products(workspace_id);

CREATE UNIQUE INDEX IF NOT EXISTS invoices_workspace_number_idx
  ON public.invoices(workspace_id, number);

CREATE INDEX IF NOT EXISTS invoices_workspace_idx
  ON public.invoices(workspace_id);

CREATE INDEX IF NOT EXISTS invoices_status_idx
  ON public.invoices(workspace_id, status);

CREATE INDEX IF NOT EXISTS invoice_items_invoice_idx
  ON public.invoice_items(invoice_id);

CREATE INDEX IF NOT EXISTS payments_invoice_idx
  ON public.payments(invoice_id);

-- =========================================================
-- UPDATED_AT TRIGGERS (reuses the CRM foundation function)
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.products;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.invoices;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- ROW LEVEL SECURITY — same pattern as the CRM foundation:
-- internal roles only (owner, admin, manager, member);
-- client-role accounts are excluded. No anon policies: the
-- public invoice view goes through get_public_invoice() below.
-- =========================================================

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'products',
    'invoices',
    'invoice_items',
    'payments'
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
ON public.products,
   public.invoices,
   public.invoice_items,
   public.payments
TO authenticated;

-- =========================================================
-- PUBLIC INVOICE VIEW
-- Read-only, security-definer: returns exactly what a public
-- invoice page needs and nothing else (no workspace internals,
-- no created_by, no other invoices). Returns NULL when the
-- invoice does not exist.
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
    'status', i.status,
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
  WHERE i.id = p_invoice_id;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_invoice(UUID) TO anon, authenticated;

-- =========================================================
-- END INVOICING
-- =========================================================
