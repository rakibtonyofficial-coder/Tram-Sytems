-- =========================================================
-- TRAM CONTROL — SALES COMPLETE (Improvement 3)
-- 1. Deals: a separate free-text note next to the (now
--    fixed-list) lost reason, so "Chose competitor" can carry
--    the detail "went with Acme on price".
-- 2. Proposals: is_template flag — a proposal row flagged as
--    a template is a reusable starting point, never a client
--    document (templates stay in draft and are excluded from
--    the proposals list, counts and public surface).
-- All additive; nothing existing is changed or removed.
-- =========================================================

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS lost_note TEXT;

ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS proposals_workspace_template_idx
  ON public.proposals (workspace_id, is_template);
