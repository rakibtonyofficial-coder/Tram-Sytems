-- =========================================================
-- TRAM CONTROL — FORMS & PUBLIC FORM SUBMISSIONS
-- Run AFTER the CRM foundation + projects migrations (reuses
-- crm_set_updated_at and the has_workspace_role RLS pattern).
--
-- Public access: anonymous visitors never touch the tables.
-- Two SECURITY DEFINER functions (get_public_form /
-- submit_public_form) are the only public surface, granted to
-- anon + authenticated. No anon policies are added anywhere.
-- =========================================================

-- 1. FORMS
-- fields:   JSONB array of {key, label, type, required, options?}
--           type IN ('text','email','phone','textarea','number','select')
-- settings: JSONB object {create_contact boolean,
--           success_message text, redirect_url text}
CREATE TABLE IF NOT EXISTS public.forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

-- 2. FORM SUBMISSIONS
CREATE TABLE IF NOT EXISTS public.form_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  form_id UUID NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS forms_workspace_idx
  ON public.forms(workspace_id);

CREATE INDEX IF NOT EXISTS form_submissions_form_idx
  ON public.form_submissions(form_id);

CREATE INDEX IF NOT EXISTS form_submissions_workspace_idx
  ON public.form_submissions(workspace_id);

-- =========================================================
-- UPDATED_AT TRIGGER (reuses the CRM foundation function)
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.forms;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.forms
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- ACTIVITIES: allow the 'form_submission' activity type.
-- The CRM foundation CHECK only lists call/meeting/email/
-- task/note/follow_up, so it is widened here (existing values
-- are preserved; the old constraint is found by definition
-- rather than by name so this is safe to re-run).
-- =========================================================

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'activities'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%activity_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.activities DROP CONSTRAINT %I', c.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_activity_type_check
  CHECK (activity_type IN (
    'call', 'meeting', 'email', 'task', 'note', 'follow_up', 'form_submission'
  ));

-- =========================================================
-- ROW LEVEL SECURITY — same pattern as projects/tasks:
-- internal roles only (owner, admin, manager, member).
-- NO policies for anon: public reads/writes go through the
-- SECURITY DEFINER functions below.
-- =========================================================

ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['forms', 'form_submissions']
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
ON public.forms, public.form_submissions
TO authenticated;

-- =========================================================
-- PUBLIC FORM READ — returns only what the public page may
-- see, and only while the form is active. NULL otherwise.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_public_form(p_form_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_form public.forms%ROWTYPE;
BEGIN
  SELECT * INTO v_form
  FROM public.forms
  WHERE id = p_form_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_form.id,
    'name', v_form.name,
    'description', v_form.description,
    'fields', COALESCE(v_form.fields, '[]'::jsonb),
    'success_message', v_form.settings ->> 'success_message',
    'redirect_url', v_form.settings ->> 'redirect_url'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_form(UUID) TO anon, authenticated;

-- =========================================================
-- PUBLIC FORM SUBMIT — the only public write path.
-- - Rejects missing / inactive forms.
-- - Inserts the submission under the form's workspace.
-- - When settings.create_contact is true and an email is
--   present, finds-or-creates the contact (match on email),
--   links the submission, and logs a 'form_submission'
--   activity on the contact timeline.
-- contacts.created_by / activities.created_by are NOT NULL
-- with an auth.uid() default (NULL for anon), so the
-- workspace creator is recorded as the author.
-- =========================================================

CREATE OR REPLACE FUNCTION public.submit_public_form(p_form_id UUID, p_data JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_form public.forms%ROWTYPE;
  v_submission_id UUID;
  v_contact_id UUID := NULL;
  v_creator UUID;
  v_field JSONB;
  v_email TEXT;
  v_phone TEXT;
  v_full_name TEXT;
  v_first_name TEXT;
  v_last_name TEXT;
  v_space INT;
BEGIN
  SELECT * INTO v_form
  FROM public.forms
  WHERE id = p_form_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'form_not_available');
  END IF;

  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_data');
  END IF;

  -- Resolve email / phone: well-known keys first, then the
  -- field definitions (a field of type email/phone wins).
  v_email := NULLIF(btrim(p_data ->> 'email'), '');
  v_phone := NULLIF(btrim(p_data ->> 'phone'), '');

  FOR v_field IN SELECT * FROM jsonb_array_elements(COALESCE(v_form.fields, '[]'::jsonb))
  LOOP
    IF v_email IS NULL AND v_field ->> 'type' = 'email' THEN
      v_email := NULLIF(btrim(p_data ->> (v_field ->> 'key')), '');
    END IF;
    IF v_phone IS NULL AND v_field ->> 'type' = 'phone' THEN
      v_phone := NULLIF(btrim(p_data ->> (v_field ->> 'key')), '');
    END IF;
  END LOOP;

  -- Find-or-create the contact when the form asks for it.
  IF COALESCE((v_form.settings ->> 'create_contact')::boolean, false)
     AND v_email IS NOT NULL THEN
    SELECT id INTO v_contact_id
    FROM public.contacts
    WHERE workspace_id = v_form.workspace_id
      AND lower(email) = lower(v_email)
    ORDER BY created_at
    LIMIT 1;

    IF v_contact_id IS NULL THEN
      SELECT created_by INTO v_creator
      FROM public.workspaces
      WHERE id = v_form.workspace_id;

      v_creator := COALESCE(v_creator, v_form.created_by);

      -- Best-effort name: explicit first/last keys, else a
      -- single name/full_name value split on the first space.
      v_first_name := NULLIF(btrim(p_data ->> 'first_name'), '');
      v_last_name := NULLIF(btrim(p_data ->> 'last_name'), '');
      v_full_name := COALESCE(
        NULLIF(btrim(p_data ->> 'full_name'), ''),
        NULLIF(btrim(p_data ->> 'name'), '')
      );

      IF v_first_name IS NULL AND v_full_name IS NOT NULL THEN
        v_space := position(' ' IN v_full_name);
        IF v_space > 0 THEN
          v_first_name := btrim(left(v_full_name, v_space - 1));
          v_last_name := COALESCE(v_last_name, NULLIF(btrim(substr(v_full_name, v_space + 1)), ''));
        ELSE
          v_first_name := v_full_name;
        END IF;
      END IF;

      v_first_name := COALESCE(
        NULLIF(v_first_name, ''),
        NULLIF(split_part(v_email, '@', 1), ''),
        'Form lead'
      );

      INSERT INTO public.contacts (
        workspace_id, first_name, last_name, email, phone,
        lifecycle_stage, source, created_by
      )
      VALUES (
        v_form.workspace_id, v_first_name, v_last_name, v_email, v_phone,
        'lead', 'form', v_creator
      )
      RETURNING id INTO v_contact_id;
    END IF;
  END IF;

  INSERT INTO public.form_submissions (workspace_id, form_id, contact_id, data)
  VALUES (v_form.workspace_id, v_form.id, v_contact_id, p_data)
  RETURNING id INTO v_submission_id;

  -- Timeline entry on the contact, when one was linked.
  IF v_contact_id IS NOT NULL THEN
    IF v_creator IS NULL THEN
      SELECT created_by INTO v_creator
      FROM public.workspaces
      WHERE id = v_form.workspace_id;
      v_creator := COALESCE(v_creator, v_form.created_by);
    END IF;

    INSERT INTO public.activities (
      workspace_id, contact_id, activity_type, title, completed_at, created_by
    )
    VALUES (
      v_form.workspace_id,
      v_contact_id,
      'form_submission',
      'Form submission: ' || v_form.name,
      now(),
      v_creator
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'submission_id', v_submission_id,
    'contact_id', v_contact_id,
    'success_message', v_form.settings ->> 'success_message',
    'redirect_url', v_form.settings ->> 'redirect_url'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_public_form(UUID, JSONB) TO anon, authenticated;

-- =========================================================
-- END FORMS
-- =========================================================
