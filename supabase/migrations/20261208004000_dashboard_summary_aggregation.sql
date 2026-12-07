-- Dashboard summary aggregation.
-- SECURITY INVOKER preserves the authenticated user's existing RLS access.

-- Targeted partial index for the dashboard's open-deal aggregation.
CREATE INDEX IF NOT EXISTS deals_open_workspace_currency_idx
  ON public.deals (workspace_id, currency)
  INCLUDE (value)
  WHERE status = 'open';

-- Return open-deal count and pipeline value without transferring deal rows.
-- When multiple currencies exist, report the currency with the largest total.
CREATE OR REPLACE FUNCTION public.get_dashboard_pipeline(
  p_workspace_id UUID
)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH open_deals AS (
    SELECT currency, value
    FROM public.deals
    WHERE workspace_id = p_workspace_id
      AND status = 'open'
  ),
  currency_totals AS (
    SELECT
      currency,
      SUM(value) AS total
    FROM open_deals
    GROUP BY currency
  ),
  selected_currency AS (
    SELECT currency
    FROM currency_totals
    ORDER BY total DESC, currency
    LIMIT 1
  )
  SELECT jsonb_build_object(
    'openDeals',
    (SELECT COUNT(*) FROM open_deals),
    'pipelineCurrency',
    COALESCE((SELECT currency FROM selected_currency), 'BDT'),
    'pipelineValue',
    COALESCE((
      SELECT total
      FROM currency_totals
      WHERE currency = (SELECT currency FROM selected_currency)
    ), 0)
  );
$$;

-- Return grouped task counts for the dashboard's selected projects.
-- Includes subtasks; cancelled tasks are excluded from both counts.
CREATE OR REPLACE FUNCTION public.get_dashboard_project_progress(
  p_workspace_id UUID,
  p_project_ids UUID[]
)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'projectId', progress.project_id,
        'done', progress.done_count,
        'total', progress.total_count
      )
      ORDER BY progress.project_id
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      project_id,
      COUNT(*) FILTER (WHERE status = 'done')::INTEGER AS done_count,
      COUNT(*)::INTEGER AS total_count
    FROM public.tasks
    WHERE workspace_id = p_workspace_id
      AND project_id = ANY(COALESCE(p_project_ids, ARRAY[]::UUID[]))
      AND status <> 'cancelled'
    GROUP BY project_id
  ) AS progress;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_pipeline(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_pipeline(UUID)
  TO authenticated;

REVOKE ALL ON FUNCTION public.get_dashboard_project_progress(UUID, UUID[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_project_progress(UUID, UUID[])
  TO authenticated;
