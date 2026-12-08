-- =========================================================
-- BOOKINGS / CALENDAR — appointments the team manages inside
-- the app (the Bookings section: calendar, list, requests).
--
-- Until now a website booking request only created a lead and
-- a "Confirm booking" follow-up (20261208001000); there was
-- nowhere to hold the appointment itself. This migration:
--   1. creates the `bookings` table with the same RLS model
--      as the CRM tables (activities in 20261206210000:
--      members read/write, delete is owner/admin/manager),
--   2. re-creates create_website_lead so that, in booking
--      mode, the same submission ALSO raises a bookings row
--      (status 'requested', source 'website'). The public
--      wrappers submit_page_lead / submit_funnel_lead are
--      re-stated unchanged — they delegate to the helper.
--
-- Preferred date/time: the lead form sends them as separate
-- structured fields (native date/time inputs), so when BOTH
-- are present they become the requested starts_at. The
-- literal preferences also stay in the booking notes, so no
-- information depends on timezone interpretation. When only
-- a date was given, starts_at stays NULL — the request waits
-- in the "Requests to schedule" inbox for a human to set
-- the moment. Free text is never parsed into a timestamp.
-- No email is sent (no provider is connected).
-- =========================================================

-- =========================================================
-- 1. BOOKINGS TABLE
-- =========================================================

CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  service TEXT,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'done', 'cancelled', 'no_show')),
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bookings_workspace_starts_idx
  ON public.bookings(workspace_id, starts_at);

CREATE INDEX IF NOT EXISTS bookings_workspace_status_idx
  ON public.bookings(workspace_id, status);

-- Same updated_at trigger the CRM tables use.
DROP TRIGGER IF EXISTS set_updated_at ON public.bookings;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- 2. ROW LEVEL SECURITY — mirrors the activities pattern in
-- 20261206210000 exactly: workspace members (owner, admin,
-- manager, member) select/insert/update; delete is limited
-- to owner, admin, manager. Client-role accounts excluded.
-- =========================================================

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bookings_select ON public.bookings;
CREATE POLICY bookings_select ON public.bookings
  FOR SELECT TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS bookings_insert ON public.bookings;
CREATE POLICY bookings_insert ON public.bookings
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS bookings_update ON public.bookings;
CREATE POLICY bookings_update ON public.bookings
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ))
  WITH CHECK (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager', 'member']::text[]
  ));

DROP POLICY IF EXISTS bookings_delete ON public.bookings;
CREATE POLICY bookings_delete ON public.bookings
  FOR DELETE TO authenticated
  USING (public.has_workspace_role(
    workspace_id,
    ARRAY['owner', 'admin', 'manager']::text[]
  ));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO authenticated;

-- =========================================================
-- 3. WEBSITE BOOKING WIRING — create_website_lead gains one
-- extra insert in booking mode. Everything else (honeypot,
-- validation, find-or-create contact, note activity, the
-- next-day follow-up) is byte-for-byte the 20261208001000
-- behaviour. The booking insert is guarded so it can never
-- break lead capture itself.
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

      INSERT INTO public.bookings (
        workspace_id, contact_id, title, service, starts_at,
        status, notes, source, created_by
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
        p_creator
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
-- Unchanged from 20261208001000; re-stated so this migration
-- carries the whole contract. The page must be live (page +
-- site published) and the section must exist in the stored
-- sections with type 'lead_form'; its stored props decide
-- the mode — the client cannot choose it.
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
-- Unchanged from 20261208001000; same contract, resolved
-- through the funnel step; the funnel must be published.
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
-- END BOOKINGS
-- =========================================================
