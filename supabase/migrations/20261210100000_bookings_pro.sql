-- =========================================================
-- BOOKINGS PRO — booking types, assignees, availability and
-- the data the server-side conflict check stands on.
--
-- Until this migration runs, the app feature-detects the
-- missing tables/columns and behaves exactly like Bookings
-- v1 (calendar, list, requests, manual create, website
-- ingestion): no type picker, no assignee, no conflict
-- check. Everything here is additive.
--
--   1. booking_types — named appointments (name, default
--      duration, buffer minutes, active flag).
--   2. bookings gains booking_type_id (nullable FK) and
--      assigned_to (nullable workspace member). The
--      free-text `service` column stays and is kept synced
--      to the type name, so website bookings and older rows
--      keep reading exactly as before.
--   3. booking_availability — one row per member per
--      weekday (JS getDay() convention: 0 = Sunday).
--      NO rows for a member means "always available".
--   4. booking_days_off — single dates a member is off.
--   5. create_website_lead is re-created so a website
--      booking whose service matches an active type name
--      (case-insensitive) is linked to that type. The link
--      sits inside the existing exception guard: a problem
--      here can never break lead capture.
--
-- RLS on every new table mirrors bookings (20261209033000):
-- members select/insert/update, delete owner/admin/manager.
-- No email is sent by anything in this migration.
-- =========================================================

-- =========================================================
-- 1. BOOKING TYPES
-- =========================================================

CREATE TABLE IF NOT EXISTS public.booking_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 60
    CHECK (duration_minutes > 0 AND duration_minutes <= 1440),
  buffer_minutes INT NOT NULL DEFAULT 0
    CHECK (buffer_minutes >= 0 AND buffer_minutes <= 1440),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS booking_types_workspace_idx
  ON public.booking_types(workspace_id, is_active);

DROP TRIGGER IF EXISTS set_updated_at ON public.booking_types;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.booking_types
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

ALTER TABLE public.booking_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_types_select ON public.booking_types;
CREATE POLICY booking_types_select ON public.booking_types
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_types_insert ON public.booking_types;
CREATE POLICY booking_types_insert ON public.booking_types
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_types_update ON public.booking_types;
CREATE POLICY booking_types_update ON public.booking_types
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ))
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_types_delete ON public.booking_types;
CREATE POLICY booking_types_delete ON public.booking_types
  FOR DELETE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager']::text[]
  ));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_types TO authenticated;

-- =========================================================
-- 2. BOOKINGS GAINS TYPE + ASSIGNEE
-- =========================================================

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_type_id UUID
    REFERENCES public.booking_types(id) ON DELETE SET NULL;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS assigned_to UUID
    REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS bookings_workspace_assignee_starts_idx
  ON public.bookings(workspace_id, assigned_to, starts_at);

-- =========================================================
-- 3. WEEKLY AVAILABILITY — one row per member per weekday.
-- weekday uses the JS Date.getDay() convention (0 = Sunday)
-- so the app can compare against a Date directly. A member
-- with NO rows is treated as always available.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.booking_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  weekday INT NOT NULL CHECK (weekday >= 0 AND weekday <= 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time),
  UNIQUE (workspace_id, user_id, weekday)
);

CREATE INDEX IF NOT EXISTS booking_availability_workspace_user_idx
  ON public.booking_availability(workspace_id, user_id);

DROP TRIGGER IF EXISTS set_updated_at ON public.booking_availability;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.booking_availability
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

ALTER TABLE public.booking_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_availability_select ON public.booking_availability;
CREATE POLICY booking_availability_select ON public.booking_availability
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_availability_insert ON public.booking_availability;
CREATE POLICY booking_availability_insert ON public.booking_availability
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_availability_update ON public.booking_availability;
CREATE POLICY booking_availability_update ON public.booking_availability
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ))
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_availability_delete ON public.booking_availability;
CREATE POLICY booking_availability_delete ON public.booking_availability
  FOR DELETE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager']::text[]
  ));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_availability TO authenticated;

-- =========================================================
-- 4. DAYS OFF — single dates a member does not work.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.booking_days_off (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id, date)
);

CREATE INDEX IF NOT EXISTS booking_days_off_workspace_user_idx
  ON public.booking_days_off(workspace_id, user_id, date);

ALTER TABLE public.booking_days_off ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booking_days_off_select ON public.booking_days_off;
CREATE POLICY booking_days_off_select ON public.booking_days_off
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_days_off_insert ON public.booking_days_off;
CREATE POLICY booking_days_off_insert ON public.booking_days_off
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_days_off_update ON public.booking_days_off;
CREATE POLICY booking_days_off_update ON public.booking_days_off
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ))
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS booking_days_off_delete ON public.booking_days_off;
CREATE POLICY booking_days_off_delete ON public.booking_days_off
  FOR DELETE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager']::text[]
  ));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_days_off TO authenticated;

-- =========================================================
-- 5. WEBSITE BOOKING WIRING — create_website_lead re-created
-- from 20261209033000 with ONE addition inside the guarded
-- booking insert: when the visitor's chosen service matches
-- an active booking type name (case-insensitive), the new
-- booking is linked to that type. Everything else — honeypot,
-- validation, find-or-create contact, note activity, the
-- next-day follow-up, the exception guard — is unchanged.
-- =========================================================

CREATE OR REPLACE FUNCTION public.create_website_lead(
  p_workspace_id UUID,
  p_creator UUID,
  p_source TEXT,
  p_title TEXT,
  p_mode TEXT,
  p_data JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contact_id UUID := NULL;
  v_email TEXT;
  v_phone TEXT;
  v_full_name TEXT;
  v_first_name TEXT;
  v_last_name TEXT;
  v_space INT;
  v_service TEXT;
  v_pref_date TEXT;
  v_pref_time TEXT;
  v_message TEXT;
  v_note_lines TEXT[] := ARRAY[]::TEXT[];
  v_is_new BOOLEAN := false;
  v_starts_at TIMESTAMPTZ := NULL;
  v_type_id UUID := NULL;
BEGIN
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_data');
  END IF;

  -- Honeypot: real visitors never fill the hidden field.
  -- Pretend success so bots learn nothing, store nothing.
  IF NULLIF(btrim(p_data ->> 'website'), '') IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'contact_id', NULL);
  END IF;

  v_full_name := NULLIF(btrim(p_data ->> 'name'), '');
  v_email := NULLIF(btrim(p_data ->> 'email'), '');
  v_phone := NULLIF(btrim(p_data ->> 'phone'), '');
  v_service := NULLIF(btrim(p_data ->> 'service'), '');
  v_pref_date := NULLIF(btrim(p_data ->> 'preferred_date'), '');
  v_pref_time := NULLIF(btrim(p_data ->> 'preferred_time'), '');
  v_message := NULLIF(btrim(p_data ->> 'message'), '');

  IF v_full_name IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_name');
  END IF;
  IF v_email IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_email');
  END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_email');
  END IF;
  IF p_mode = 'booking' AND v_pref_date IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_date');
  END IF;

  -- Find-or-create the contact (match on email, like the
  -- forms module). Existing contacts keep their stage and
  -- status — a new enquiry never downgrades a customer.
  SELECT id INTO v_contact_id
  FROM public.contacts
  WHERE workspace_id = p_workspace_id
    AND lower(email) = lower(v_email)
  ORDER BY created_at
  LIMIT 1;

  IF v_contact_id IS NULL THEN
    v_space := position(' ' IN v_full_name);
    IF v_space > 0 THEN
      v_first_name := btrim(left(v_full_name, v_space - 1));
      v_last_name := NULLIF(btrim(substr(v_full_name, v_space + 1)), '');
    ELSE
      v_first_name := v_full_name;
      v_last_name := NULL;
    END IF;

    INSERT INTO public.contacts (
      workspace_id, first_name, last_name, email, phone,
      lifecycle_stage, lead_status, source, created_by
    )
    VALUES (
      p_workspace_id, v_first_name, v_last_name, v_email, v_phone,
      'lead', 'new', p_source, p_creator
    )
    RETURNING id INTO v_contact_id;
    v_is_new := true;
  END IF;

  -- The enquiry itself, on the contact timeline.
  IF v_service IS NOT NULL THEN
    v_note_lines := array_append(v_note_lines, 'Interested in: ' || v_service);
  END IF;
  IF v_pref_date IS NOT NULL THEN
    v_note_lines := array_append(v_note_lines, 'Preferred date: ' || v_pref_date);
  END IF;
  IF v_pref_time IS NOT NULL THEN
    v_note_lines := array_append(v_note_lines, 'Preferred time: ' || v_pref_time);
  END IF;
  IF v_phone IS NOT NULL THEN
    v_note_lines := array_append(v_note_lines, 'Phone: ' || v_phone);
  END IF;
  IF v_message IS NOT NULL THEN
    v_note_lines := array_append(v_note_lines, 'Message: ' || v_message);
  END IF;
  IF NOT v_is_new THEN
    v_note_lines := array_append(
      v_note_lines,
      'Note: this email already existed in the CRM, so the enquiry was added to that contact.'
    );
  END IF;

  INSERT INTO public.activities (
    workspace_id, contact_id, activity_type, title, description,
    completed_at, created_by
  )
  VALUES (
    p_workspace_id,
    v_contact_id,
    'note',
    CASE WHEN p_mode = 'booking'
      THEN 'Booking request — ' || p_title
      ELSE 'Website enquiry — ' || p_title
    END,
    NULLIF(array_to_string(v_note_lines, E'\n'), ''),
    now(),
    p_creator
  );

  -- Booking mode: a next-day follow-up for the owner.
  IF p_mode = 'booking' THEN
    INSERT INTO public.activities (
      workspace_id, contact_id, activity_type, title, description,
      due_at, assigned_to, created_by
    )
    VALUES (
      p_workspace_id,
      v_contact_id,
      'follow_up',
      'Confirm booking — ' || v_full_name,
      NULLIF(array_to_string(v_note_lines, E'\n'), ''),
      now() + interval '1 day',
      p_creator,
      p_creator
    );
  END IF;

  -- Booking mode: the appointment request itself, so it lands
  -- in the Bookings module (Requests inbox + calendar once
  -- scheduled). Guarded: a booking problem must never break
  -- the lead capture above.
  IF p_mode = 'booking' THEN
    BEGIN
      -- Preferred date/time are structured fields (native
      -- date/time inputs). Only when BOTH arrived do they
      -- become a requested start; a bad value leaves the
      -- request unscheduled instead of failing the submit.
      IF v_pref_date IS NOT NULL AND v_pref_time IS NOT NULL THEN
        BEGIN
          v_starts_at := (v_pref_date || 'T' || v_pref_time)::timestamptz;
        EXCEPTION WHEN others THEN
          v_starts_at := NULL;
        END;
      END IF;

      -- Bookings Pro: link the type whose name matches the
      -- visitor's chosen service, when one exists. Best
      -- effort — no match simply leaves the type unset.
      IF v_service IS NOT NULL THEN
        SELECT id INTO v_type_id
        FROM public.booking_types
        WHERE workspace_id = p_workspace_id
          AND is_active = true
          AND lower(name) = lower(v_service)
        ORDER BY created_at
        LIMIT 1;
      END IF;

      INSERT INTO public.bookings (
        workspace_id, contact_id, title, service, starts_at,
        status, notes, source, created_by, booking_type_id
      )
      VALUES (
        p_workspace_id,
        v_contact_id,
        CASE WHEN v_service IS NOT NULL
          THEN 'Booking — ' || v_service
          ELSE 'Booking request'
        END,
        v_service,
        v_starts_at,
        'requested',
        NULLIF(array_to_string(v_note_lines, E'\n'), ''),
        'website',
        p_creator,
        v_type_id
      );
    EXCEPTION WHEN others THEN
      -- Bookings are an addition to lead capture, never a
      -- reason for a visitor's enquiry to fail.
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object('ok', true, 'contact_id', v_contact_id);
END;
$$;

-- The helper is internal: only the definer wrappers below
-- may reach it (they run as the owner, so the calls work).
REVOKE ALL ON FUNCTION public.create_website_lead(UUID, UUID, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;

-- =========================================================
-- PUBLIC PAGE SUBMIT — /p/<slug> lead_form sections.
-- Unchanged from 20261209033000; re-stated so this migration
-- carries the whole contract.
-- =========================================================

CREATE OR REPLACE FUNCTION public.submit_page_lead(
  p_page_id UUID,
  p_section_id TEXT,
  p_data JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_page public.site_pages%ROWTYPE;
  v_section JSONB;
  v_creator UUID;
BEGIN
  SELECT p.* INTO v_page
  FROM public.site_pages p
  JOIN public.sites s ON s.id = p.site_id
  WHERE p.id = p_page_id
    AND p.is_published = true
    AND s.is_published = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'page_not_available');
  END IF;

  SELECT elem INTO v_section
  FROM jsonb_array_elements(COALESCE(v_page.sections, '[]'::jsonb)) AS elem
  WHERE elem ->> 'id' = p_section_id
    AND elem ->> 'type' = 'lead_form'
  LIMIT 1;

  IF v_section IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'page_not_available');
  END IF;

  SELECT created_by INTO v_creator
  FROM public.workspaces
  WHERE id = v_page.workspace_id;
  v_creator := COALESCE(v_creator, v_page.created_by);

  RETURN public.create_website_lead(
    v_page.workspace_id,
    v_creator,
    'Website — ' || v_page.title,
    v_page.title,
    CASE WHEN v_section -> 'props' ->> 'mode' = 'booking'
      THEN 'booking' ELSE 'lead' END,
    p_data
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_page_lead(UUID, TEXT, JSONB)
  TO anon, authenticated;

-- =========================================================
-- PUBLIC FUNNEL SUBMIT — /go/<slug> lead_form sections.
-- Unchanged from 20261209033000; same contract.
-- =========================================================

CREATE OR REPLACE FUNCTION public.submit_funnel_lead(
  p_step_id UUID,
  p_section_id TEXT,
  p_data JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_step public.funnel_steps%ROWTYPE;
  v_funnel public.funnels%ROWTYPE;
  v_section JSONB;
  v_creator UUID;
BEGIN
  SELECT fs.* INTO v_step
  FROM public.funnel_steps fs
  JOIN public.funnels f ON f.id = fs.funnel_id
  WHERE fs.id = p_step_id
    AND f.is_published = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'page_not_available');
  END IF;

  SELECT * INTO v_funnel
  FROM public.funnels
  WHERE id = v_step.funnel_id;

  SELECT elem INTO v_section
  FROM jsonb_array_elements(COALESCE(v_step.sections, '[]'::jsonb)) AS elem
  WHERE elem ->> 'id' = p_section_id
    AND elem ->> 'type' = 'lead_form'
  LIMIT 1;

  IF v_section IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'page_not_available');
  END IF;

  SELECT created_by INTO v_creator
  FROM public.workspaces
  WHERE id = v_step.workspace_id;
  v_creator := COALESCE(v_creator, v_funnel.created_by);

  RETURN public.create_website_lead(
    v_step.workspace_id,
    v_creator,
    'Website — ' || v_funnel.name,
    v_funnel.name,
    CASE WHEN v_section -> 'props' ->> 'mode' = 'booking'
      THEN 'booking' ELSE 'lead' END,
    p_data
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_funnel_lead(UUID, TEXT, JSONB)
  TO anon, authenticated;

-- =========================================================
-- END BOOKINGS PRO
-- =========================================================
