-- =========================================================
-- TRAM CONTROL — NOTIFICATIONS FOUNDATION
-- Run AFTER the team management migration (reuses the
-- has_workspace_role RLS pattern).
--
-- One row per recipient. A row is created by any workspace
-- member (server actions call src/lib/control/notify.ts
-- after a business event succeeds) and is then owned by
-- the recipient: only the recipient can read, mark-read or
-- delete their own notifications.
--
-- `type` is a free-form event key ('task_assigned',
-- 'deal_won', 'deal_lost', 'payment_received',
-- 'follow_up_due', ...) so new event sources do not need
-- a schema change.
-- =========================================================

-- 1. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON public.notifications(user_id, is_read);

CREATE INDEX IF NOT EXISTS notifications_workspace_created_idx
  ON public.notifications(workspace_id, created_at DESC);

-- =========================================================
-- ROW LEVEL SECURITY
-- - SELECT / UPDATE / DELETE: the recipient themself only
--   (user_id = auth.uid()).
-- - INSERT: any member of the workspace the notification
--   belongs to (all roles) — server actions create rows for
--   other members when business events happen.
-- No anon policies.
-- =========================================================

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS notifications_select ON public.notifications';
  EXECUTE 'DROP POLICY IF EXISTS notifications_insert ON public.notifications';
  EXECUTE 'DROP POLICY IF EXISTS notifications_update ON public.notifications';
  EXECUTE 'DROP POLICY IF EXISTS notifications_delete ON public.notifications';

  EXECUTE
    'CREATE POLICY notifications_select ON public.notifications
     FOR SELECT TO authenticated
     USING (user_id = auth.uid())';

  EXECUTE
    'CREATE POLICY notifications_insert ON public.notifications
     FOR INSERT TO authenticated
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'', ''member'', ''client'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY notifications_update ON public.notifications
     FOR UPDATE TO authenticated
     USING (user_id = auth.uid())
     WITH CHECK (user_id = auth.uid())';

  EXECUTE
    'CREATE POLICY notifications_delete ON public.notifications
     FOR DELETE TO authenticated
     USING (user_id = auth.uid())';
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.notifications
TO authenticated;

-- =========================================================
-- END NOTIFICATIONS FOUNDATION
-- =========================================================
