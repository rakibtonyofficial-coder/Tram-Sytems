-- Reduce large task-page payloads by aggregating in PostgreSQL.
-- SECURITY INVOKER keeps the caller's existing RLS policies in effect.

CREATE OR REPLACE FUNCTION public.get_task_time_summaries(
  p_workspace_id UUID,
  p_task_ids UUID[]
)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH requested_tasks AS (
    SELECT unnest(COALESCE(p_task_ids, ARRAY[]::UUID[])) AS task_id
  ),
  stopped_totals AS (
    SELECT
      te.task_id,
      COALESCE(SUM(te.minutes) FILTER (WHERE te.minutes IS NOT NULL), 0)::BIGINT
        AS logged_minutes
    FROM public.time_entries AS te
    INNER JOIN requested_tasks AS rt ON rt.task_id = te.task_id
    WHERE te.workspace_id = p_workspace_id
    GROUP BY te.task_id
  ),
  running_entries AS (
    SELECT DISTINCT ON (te.task_id)
      te.task_id,
      te.user_id,
      te.started_at
    FROM public.time_entries AS te
    INNER JOIN requested_tasks AS rt ON rt.task_id = te.task_id
    WHERE te.workspace_id = p_workspace_id
      AND te.minutes IS NULL
      AND te.started_at IS NOT NULL
    ORDER BY te.task_id, te.started_at DESC
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'taskId', rt.task_id,
        'loggedMinutes', COALESCE(st.logged_minutes, 0),
        'runningUserId', re.user_id,
        'runningStartedAt', re.started_at
      )
      ORDER BY rt.task_id
    ),
    '[]'::jsonb
  )
  FROM requested_tasks AS rt
  LEFT JOIN stopped_totals AS st ON st.task_id = rt.task_id
  LEFT JOIN running_entries AS re ON re.task_id = rt.task_id;
$$;

-- The Projects page only needs root-task counts, not every task row.
CREATE OR REPLACE FUNCTION public.get_project_task_progress(
  p_workspace_id UUID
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
        'total', progress.total_count,
        'done', progress.done_count
      )
      ORDER BY progress.project_id
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      t.project_id,
      COUNT(*)::INTEGER AS total_count,
      COUNT(*) FILTER (WHERE t.status = 'done')::INTEGER AS done_count
    FROM public.tasks AS t
    WHERE t.workspace_id = p_workspace_id
      AND t.parent_id IS NULL
    GROUP BY t.project_id
  ) AS progress;
$$;

REVOKE ALL ON FUNCTION public.get_task_time_summaries(UUID, UUID[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_task_time_summaries(UUID, UUID[])
  TO authenticated;

REVOKE ALL ON FUNCTION public.get_project_task_progress(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_task_progress(UUID)
  TO authenticated;
