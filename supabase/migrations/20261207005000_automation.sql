-- =========================================================
-- TRAM CONTROL — AUTOMATION ENGINE (spec Module 08)
-- Rule-based workflows that actually execute inside the
-- app: event emits from CRM/Sales/Projects/Finance actions
-- call lib/control/automation.ts, which evaluates
-- conditions and runs actions synchronously, logging every
-- execution. Scheduled triggers (invoice overdue, task
-- deadlines, timed workflows) run through an on-demand
-- sweep — there is no background worker with database
-- write access yet (that needs a server service key).
-- =========================================================

CREATE TABLE IF NOT EXISTS public.automation_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL,
  -- Trigger-specific settings, e.g. { "frequency": "daily" } for
  -- scheduled workflows.
  trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- [{ "field", "operator", "value" }] — all must pass (AND).
  conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- [{ "type", "config" }] — executed in order.
  actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused')),
  version INTEGER NOT NULL DEFAULT 1,
  run_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  last_run_at TIMESTAMPTZ,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.automation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL,
  workflow_name TEXT NOT NULL,
  workflow_version INTEGER NOT NULL DEFAULT 1,
  trigger_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  entity_label TEXT,
  -- success | partial | failed | skipped | test
  status TEXT NOT NULL DEFAULT 'success',
  -- [{ "type", "status", "detail" }] per action step.
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  error TEXT,
  -- Dedupes repeated emits of the same business event so a
  -- retried form post can never run a workflow twice.
  idempotency_key TEXT,
  duration_ms INTEGER,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automation_executions_workflow_fk
    FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES public.automation_workflows(workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS automation_workflows_trigger_idx
  ON public.automation_workflows(workspace_id, trigger_type, status);
CREATE INDEX IF NOT EXISTS automation_executions_workflow_idx
  ON public.automation_executions(workspace_id, workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_executions_recent_idx
  ON public.automation_executions(workspace_id, created_at DESC);

-- =========================================================
-- ROW LEVEL SECURITY — same has_workspace_role pattern.
-- =========================================================

ALTER TABLE public.automation_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['automation_workflows', 'automation_executions']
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
ON public.automation_workflows, public.automation_executions
TO authenticated;
