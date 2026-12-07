-- Return only the per-row counts used by Websites lists. SECURITY INVOKER
-- keeps the caller's existing workspace RLS policies in effect.
CREATE OR REPLACE FUNCTION public.get_website_section_counts(
  p_workspace_id UUID,
  p_site_page_ids UUID[],
  p_form_ids UUID[],
  p_funnel_ids UUID[]
)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'pageViews', COALESCE((
      SELECT jsonb_object_agg(counts.site_page_id::TEXT, counts.total)
      FROM (
        SELECT pv.site_page_id, COUNT(*)::BIGINT AS total
        FROM public.page_views AS pv
        WHERE pv.workspace_id = p_workspace_id
          AND pv.site_page_id = ANY(COALESCE(p_site_page_ids, ARRAY[]::UUID[]))
        GROUP BY pv.site_page_id
      ) AS counts
    ), '{}'::JSONB),
    'formSubmissions', COALESCE((
      SELECT jsonb_object_agg(counts.form_id::TEXT, counts.total)
      FROM (
        SELECT fs.form_id, COUNT(*)::BIGINT AS total
        FROM public.form_submissions AS fs
        WHERE fs.workspace_id = p_workspace_id
          AND fs.form_id = ANY(COALESCE(p_form_ids, ARRAY[]::UUID[]))
        GROUP BY fs.form_id
      ) AS counts
    ), '{}'::JSONB),
    'funnelSteps', COALESCE((
      SELECT jsonb_object_agg(counts.funnel_id::TEXT, counts.total)
      FROM (
        SELECT fs.funnel_id, COUNT(*)::BIGINT AS total
        FROM public.funnel_steps AS fs
        WHERE fs.workspace_id = p_workspace_id
          AND fs.funnel_id = ANY(COALESCE(p_funnel_ids, ARRAY[]::UUID[]))
        GROUP BY fs.funnel_id
      ) AS counts
    ), '{}'::JSONB)
  );
$$;

REVOKE ALL ON FUNCTION public.get_website_section_counts(UUID, UUID[], UUID[], UUID[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_website_section_counts(UUID, UUID[], UUID[], UUID[])
  TO authenticated;
