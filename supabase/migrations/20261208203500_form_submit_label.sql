-- =========================================================
-- FORM SUBMIT LABEL (2026-12-08)
--
-- The visual form builder adds a "submit button text" form
-- setting, stored in forms.settings as `submit_label`. The
-- public renderers read the form through get_public_form, so
-- the function must surface the new key alongside the
-- success_message / redirect_url it already returns.
--
-- This is a read-path addition only: submit_public_form and
-- the submission contract (data keys = field keys, contact
-- find-or-create by email) are unchanged. Until this runs,
-- the app simply falls back to the default "Submit" label.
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
    'redirect_url', v_form.settings ->> 'redirect_url',
    'submit_label', v_form.settings ->> 'submit_label'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_form(UUID) TO anon, authenticated;
