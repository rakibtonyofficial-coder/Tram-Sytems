-- Workspace task types and configurable custom fields.

CREATE TABLE IF NOT EXISTS public.task_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  color TEXT NOT NULL DEFAULT '#D92D20'
    CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.task_custom_field_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  field_type TEXT NOT NULL
    CHECK (field_type IN ('text', 'number', 'date', 'checkbox', 'dropdown')),
  task_type_id UUID,
  options JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(options) = 'array'),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'task_custom_fields_type_workspace_fk'
      AND conrelid = 'public.task_custom_field_definitions'::regclass
  ) THEN
    ALTER TABLE public.task_custom_field_definitions
      ADD CONSTRAINT task_custom_fields_type_workspace_fk
      FOREIGN KEY (workspace_id, task_type_id)
      REFERENCES public.task_types(workspace_id, id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS task_types_workspace_name_idx
  ON public.task_types(workspace_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS task_custom_fields_workspace_name_idx
  ON public.task_custom_field_definitions(workspace_id, lower(name));

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS task_type_id UUID,
  ADD COLUMN IF NOT EXISTS custom_field_values JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_task_type_workspace_fk'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_task_type_workspace_fk
      FOREIGN KEY (workspace_id, task_type_id)
      REFERENCES public.task_types(workspace_id, id)
      ON DELETE SET NULL (task_type_id);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS task_types_workspace_position_idx
  ON public.task_types(workspace_id, position, name);
CREATE INDEX IF NOT EXISTS task_custom_fields_workspace_position_idx
  ON public.task_custom_field_definitions(workspace_id, position, name);

ALTER TABLE public.task_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_custom_field_definitions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'task_types',
    'task_custom_field_definitions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS task_schema_select ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS task_schema_insert ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS task_schema_update ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS task_schema_delete ON public.%I', table_name);

    EXECUTE format(
      'CREATE POLICY task_schema_select ON public.%I
       FOR SELECT TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY task_schema_insert ON public.%I
       FOR INSERT TO authenticated
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY task_schema_update ON public.%I
       FOR UPDATE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY task_schema_delete ON public.%I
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
  ON TABLE public.task_types, public.task_custom_field_definitions
  TO authenticated;

-- Useful starting task types for workspaces that already exist.
INSERT INTO public.task_types (workspace_id, name, color, position)
SELECT w.id, seed.name, seed.color, seed.position
FROM public.workspaces AS w
CROSS JOIN (VALUES
  ('Task', '#D92D20', 0),
  ('Bug', '#B42318', 1),
  ('Feature', '#175CD3', 2),
  ('Request', '#6941C6', 3)
) AS seed(name, color, position)
ON CONFLICT DO NOTHING;
