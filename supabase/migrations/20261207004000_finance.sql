-- =========================================================
-- TRAM CONTROL — FINANCE COMPLETION (spec Module 09)
-- 1. Invoices can link to a project (revenue by project).
-- 2. Expenses table (receipts live in the existing private
--    'project-files' bucket under "<workspace>/receipts/…").
-- 3. Recurring invoice templates. Generation is performed
--    by the app (lib/control/recurring.ts) under a member's
--    session — see the Recurring page's "Generate due"
--    action. Fully unattended generation would need a
--    server-side service key, which is not configured.
-- =========================================================

-- 1. INVOICE → PROJECT LINK
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS project_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_project_workspace_fk'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_project_workspace_fk
      FOREIGN KEY (workspace_id, project_id)
      REFERENCES public.projects(workspace_id, id)
      ON DELETE SET NULL (project_id);
  END IF;
END;
$$;

-- 2. EXPENSES
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'BDT',
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vendor TEXT,
  payment_method TEXT NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash', 'card', 'bank', 'mobile', 'other')),
  project_id UUID,
  receipt_path TEXT,
  description TEXT,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT expenses_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE SET NULL (project_id)
);

-- 3. RECURRING INVOICE TEMPLATES
CREATE TABLE IF NOT EXISTS public.recurring_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_id UUID,
  company_id UUID,
  project_id UUID,
  currency TEXT NOT NULL DEFAULT 'BDT',
  tax_rate NUMERIC NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  -- [{ "description", "quantity", "unit_price_cents", "product_id" }]
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  frequency TEXT NOT NULL DEFAULT 'monthly'
    CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'yearly')),
  due_days INTEGER NOT NULL DEFAULT 14 CHECK (due_days >= 0),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  next_run_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'ended')),
  last_generated_at TIMESTAMPTZ,
  generated_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT recurring_contact_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id) ON DELETE SET NULL (contact_id),
  CONSTRAINT recurring_company_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id) ON DELETE SET NULL (company_id),
  CONSTRAINT recurring_project_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id) ON DELETE SET NULL (project_id)
);

-- =========================================================
-- ROW LEVEL SECURITY — same has_workspace_role pattern.
-- =========================================================

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_invoices ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['expenses', 'recurring_invoices']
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
ON public.expenses, public.recurring_invoices
TO authenticated;
