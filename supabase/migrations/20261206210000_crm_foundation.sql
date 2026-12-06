-- =========================================================
-- TRAM CONTROL — CRM FOUNDATION
-- Tram Systems only
-- =========================================================

-- 1. COMPANIES
CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  website TEXT,
  industry TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

-- 2. CONTACTS
CREATE TABLE IF NOT EXISTS public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  company_id UUID,
  first_name TEXT NOT NULL,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  job_title TEXT,
  lifecycle_stage TEXT NOT NULL DEFAULT 'lead'
    CHECK (lifecycle_stage IN ('lead', 'prospect', 'customer', 'partner', 'inactive')),
  source TEXT,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT contacts_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id)
);

-- 3. SALES PIPELINES
CREATE TABLE IF NOT EXISTS public.pipelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  position INTEGER NOT NULL DEFAULT 0,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, name)
);

-- 4. PIPELINE STAGES
CREATE TABLE IF NOT EXISTS public.pipeline_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  pipeline_id UUID NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  probability INTEGER NOT NULL DEFAULT 0
    CHECK (probability BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, pipeline_id, id),
  UNIQUE (pipeline_id, name),
  CONSTRAINT stages_pipeline_workspace_fk
    FOREIGN KEY (workspace_id, pipeline_id)
    REFERENCES public.pipelines(workspace_id, id)
    ON DELETE CASCADE
);

-- 5. DEALS
CREATE TABLE IF NOT EXISTS public.deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  pipeline_id UUID NOT NULL,
  stage_id UUID NOT NULL,
  contact_id UUID,
  company_id UUID,
  title TEXT NOT NULL,
  value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  currency TEXT NOT NULL DEFAULT 'BDT',
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'won', 'lost')),
  expected_close_date DATE,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  description TEXT,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT deals_stage_pipeline_fk
    FOREIGN KEY (workspace_id, pipeline_id, stage_id)
    REFERENCES public.pipeline_stages(workspace_id, pipeline_id, id),
  CONSTRAINT deals_contact_workspace_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id)
    ON DELETE SET NULL (contact_id),
  CONSTRAINT deals_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE SET NULL (company_id)
);

-- 6. ACTIVITIES
CREATE TABLE IF NOT EXISTS public.activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  contact_id UUID,
  company_id UUID,
  deal_id UUID,
  activity_type TEXT NOT NULL
    CHECK (activity_type IN ('call', 'meeting', 'email', 'task', 'note', 'follow_up')),
  title TEXT NOT NULL,
  description TEXT,
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT activities_contact_workspace_fk
    FOREIGN KEY (workspace_id, contact_id)
    REFERENCES public.contacts(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT activities_company_workspace_fk
    FOREIGN KEY (workspace_id, company_id)
    REFERENCES public.companies(workspace_id, id)
    ON DELETE CASCADE,
  CONSTRAINT activities_deal_workspace_fk
    FOREIGN KEY (workspace_id, deal_id)
    REFERENCES public.deals(workspace_id, id)
    ON DELETE CASCADE
);

-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS companies_workspace_idx
  ON public.companies(workspace_id);

CREATE INDEX IF NOT EXISTS contacts_workspace_idx
  ON public.contacts(workspace_id);

CREATE INDEX IF NOT EXISTS contacts_company_idx
  ON public.contacts(workspace_id, company_id);

CREATE INDEX IF NOT EXISTS contacts_assigned_idx
  ON public.contacts(workspace_id, assigned_to);

CREATE INDEX IF NOT EXISTS contacts_email_idx
  ON public.contacts(workspace_id, lower(email))
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS pipelines_workspace_idx
  ON public.pipelines(workspace_id, position);

CREATE INDEX IF NOT EXISTS stages_pipeline_idx
  ON public.pipeline_stages(workspace_id, pipeline_id, position);

CREATE INDEX IF NOT EXISTS deals_workspace_idx
  ON public.deals(workspace_id);

CREATE INDEX IF NOT EXISTS deals_stage_idx
  ON public.deals(workspace_id, pipeline_id, stage_id);

CREATE INDEX IF NOT EXISTS deals_contact_idx
  ON public.deals(workspace_id, contact_id);

CREATE INDEX IF NOT EXISTS deals_assigned_idx
  ON public.deals(workspace_id, assigned_to);

CREATE INDEX IF NOT EXISTS activities_workspace_due_idx
  ON public.activities(workspace_id, due_at);

CREATE INDEX IF NOT EXISTS activities_contact_idx
  ON public.activities(workspace_id, contact_id);

CREATE INDEX IF NOT EXISTS activities_deal_idx
  ON public.activities(workspace_id, deal_id);

-- =========================================================
-- UPDATED_AT TRIGGERS
-- =========================================================

CREATE OR REPLACE FUNCTION public.crm_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'companies',
    'contacts',
    'pipelines',
    'pipeline_stages',
    'deals',
    'activities'
  ]
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS set_updated_at ON public.%I',
      table_name
    );

    EXECUTE format(
      'CREATE TRIGGER set_updated_at
       BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at()',
      table_name
    );
  END LOOP;
END;
$$;

-- =========================================================
-- ROW LEVEL SECURITY
-- Internal CRM access: owner, admin, manager, member.
-- Client-role accounts are excluded from internal CRM data.
-- =========================================================

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'companies',
    'contacts',
    'pipelines',
    'pipeline_stages',
    'deals',
    'activities'
  ]
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS crm_select ON public.%I',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS crm_insert ON public.%I',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS crm_update ON public.%I',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS crm_delete ON public.%I',
      table_name
    );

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
ON public.companies,
   public.contacts,
   public.pipelines,
   public.pipeline_stages,
   public.deals,
   public.activities
TO authenticated;

-- =========================================================
-- DEFAULT SALES PIPELINE FOR EXISTING WORKSPACES
-- =========================================================

INSERT INTO public.pipelines (workspace_id, name, description, is_default, position, created_by)
SELECT
  w.id,
  'Sales Pipeline',
  'Default sales pipeline',
  true,
  0,
  w.created_by
FROM public.workspaces w
WHERE NOT EXISTS (
  SELECT 1
  FROM public.pipelines p
  WHERE p.workspace_id = w.id
    AND p.is_default = true
);

INSERT INTO public.pipeline_stages
  (workspace_id, pipeline_id, name, position, probability)
SELECT
  p.workspace_id,
  p.id,
  stage.name,
  stage.position,
  stage.probability
FROM public.pipelines p
CROSS JOIN (
  VALUES
    ('New Lead', 0, 10),
    ('Qualified', 1, 25),
    ('Proposal', 2, 50),
    ('Negotiation', 3, 75),
    ('Won', 4, 100),
    ('Lost', 5, 0)
) AS stage(name, position, probability)
WHERE p.is_default = true
ON CONFLICT (pipeline_id, name) DO NOTHING;

-- =========================================================
-- END CRM FOUNDATION
-- =========================================================
