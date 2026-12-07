-- =========================================================
-- PAGE LEAD FORM — native lead capture on public pages and
-- funnel steps (the `lead_form` section type).
--
-- Public pages (/p/<slug>) and funnels (/go/<slug>) render a
-- lead_form section with no Forms-module dependency. A public
-- submission flows through one of two SECURITY DEFINER
-- wrappers (submit_page_lead / submit_funnel_lead), which
-- resolve the workspace + the section's stored settings
-- (mode, toggles) server-side, then share one internal
-- helper that:
--   - silently accepts honeypot-filled submissions (bots),
--   - validates name / email (and preferred date in
--     booking mode),
--   - finds-or-creates the contact as a LEAD
--     (lifecycle_stage 'lead', lead_status 'new',
--     source 'Website — <page title>'),
--   - logs a 'note' activity on the contact with the
--     enquiry details,
--   - in booking mode also creates a 'follow_up' activity
--     for the workspace owner, due the next day.
-- No email is sent (no provider is connected).
-- Mirrors the forms migration (20261206235500): contacts /
-- activities created_by are NOT NULL with an auth.uid()
-- default (NULL for anon), so the workspace creator is
-- recorded as the author.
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

  RETURN jsonb_build_object('ok', true, 'contact_id', v_contact_id);
END;
$$;

-- The helper is internal: only the definer wrappers below
-- may reach it (they run as the owner, so the calls work).
REVOKE ALL ON FUNCTION public.create_website_lead(UUID, UUID, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;

-- =========================================================
-- PUBLIC PAGE SUBMIT — /p/<slug> lead_form sections.
-- The page must be live (page + site published, the same
-- rule get_public_page applies) and the section must exist
-- in the stored sections with type 'lead_form'; its stored
-- props decide the mode — the client cannot choose it.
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
-- Same contract, resolved through the funnel step; the
-- funnel must be published (get_public_funnel's rule).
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
-- END PAGE LEAD FORM
-- =========================================================
