-- Dashboard revenue aggregation: keep large payment history inside Postgres.
-- This function runs as the authenticated caller (SECURITY INVOKER), so
-- existing RLS policies remain in force and workspace data is not bypassed.

CREATE INDEX IF NOT EXISTS payments_workspace_paid_at_invoice_idx
  ON public.payments (workspace_id, paid_at DESC, invoice_id);

CREATE OR REPLACE FUNCTION public.get_dashboard_revenue(p_workspace_id UUID)
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH clock AS (
    SELECT (now() AT TIME ZONE 'UTC')::date AS today
  ),
  scoped_payments AS (
    SELECT
      p.amount_cents::BIGINT AS amount_cents,
      p.paid_at,
      COALESCE(NULLIF(i.currency, ''), 'EUR') AS currency
    FROM public.payments p
    JOIN public.invoices i
      ON i.id = p.invoice_id
     AND i.workspace_id = p.workspace_id
    WHERE p.workspace_id = p_workspace_id
  ),
  currency_totals AS (
    SELECT currency, SUM(amount_cents) AS total
    FROM scoped_payments
    GROUP BY currency
  ),
  invoice_currency_counts AS (
    SELECT COALESCE(NULLIF(currency, ''), 'EUR') AS currency, COUNT(*) AS total
    FROM public.invoices
    WHERE workspace_id = p_workspace_id
    GROUP BY COALESCE(NULLIF(currency, ''), 'EUR')
  ),
  selected_currency AS (
    SELECT COALESCE(
      (SELECT currency FROM currency_totals ORDER BY total DESC, currency LIMIT 1),
      (SELECT currency FROM invoice_currency_counts ORDER BY total DESC, currency LIMIT 1),
      'EUR'
    ) AS currency
  ),
  selected_payments AS (
    SELECT sp.*
    FROM scoped_payments sp
    CROSS JOIN selected_currency sc
    WHERE sp.currency = sc.currency
  ),
  daily_totals AS (
    SELECT (paid_at AT TIME ZONE 'UTC')::date AS day, SUM(amount_cents) AS total
    FROM selected_payments
    CROSS JOIN clock
    WHERE (paid_at AT TIME ZONE 'UTC')::date BETWEEN clock.today - 29 AND clock.today
    GROUP BY (paid_at AT TIME ZONE 'UTC')::date
  ),
  monthly_totals AS (
    SELECT date_trunc('month', paid_at AT TIME ZONE 'UTC')::date AS month, SUM(amount_cents) AS total
    FROM selected_payments
    GROUP BY date_trunc('month', paid_at AT TIME ZONE 'UTC')::date
  ),
  totals AS (
    SELECT
      COALESCE(SUM(amount_cents), 0) AS all_time,
      COALESCE(SUM(amount_cents) FILTER (
        WHERE (paid_at AT TIME ZONE 'UTC')::date BETWEEN clock.today - 29 AND clock.today
      ), 0) AS last_30,
      COALESCE(SUM(amount_cents) FILTER (
        WHERE (paid_at AT TIME ZONE 'UTC')::date BETWEEN clock.today - 59 AND clock.today - 30
      ), 0) AS previous_30,
      COALESCE(SUM(amount_cents) FILTER (
        WHERE (paid_at AT TIME ZONE 'UTC')::date BETWEEN clock.today - 6 AND clock.today
      ), 0) AS last_7,
      COALESCE(SUM(amount_cents) FILTER (
        WHERE (paid_at AT TIME ZONE 'UTC')::date BETWEEN clock.today - 13 AND clock.today - 7
      ), 0) AS previous_7
    FROM selected_payments
    CROSS JOIN clock
  )
  SELECT jsonb_build_object(
    'currency', (SELECT currency FROM selected_currency),
    'totalAllTime', totals.all_time,
    'last30', totals.last_30,
    'prev30', totals.previous_30,
    'last7', totals.last_7,
    'prev7', totals.previous_7,
    'daily', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'date', to_char(days.day, 'YYYY-MM-DD'),
          'total', COALESCE(daily_totals.total, 0)
        )
        ORDER BY days.day
      )
      FROM clock
      CROSS JOIN LATERAL generate_series((clock.today - 29)::timestamp, clock.today::timestamp, interval '1 day') AS days(day)
      LEFT JOIN daily_totals ON daily_totals.day = days.day::date
    ), '[]'::jsonb),
    'monthly', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'label', to_char(months.month, 'Mon'),
          'total', COALESCE(monthly_totals.total, 0)
        )
        ORDER BY months.month
      )
      FROM clock
      CROSS JOIN LATERAL generate_series(
        date_trunc('month', clock.today::timestamp) - interval '23 months',
        date_trunc('month', clock.today::timestamp),
        interval '1 month'
      ) AS months(month)
      LEFT JOIN monthly_totals ON monthly_totals.month = months.month::date
    ), '[]'::jsonb)
  )
  FROM totals;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_revenue(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_revenue(UUID) TO authenticated;
