-- =========================================================
-- TRAM CONTROL — PROFILE PREFERENCES
-- Adds a per-user preferences store (default currency,
-- timezone) used by the Settings page. The profiles table
-- predates the migration chain; this column is additive
-- and safe. No RLS changes: the Settings actions update the
-- caller's own profile row and surface any policy error
-- honestly instead of claiming success.
-- =========================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
