-- =========================================================
-- TRAM CONTROL — TEAM MANAGEMENT (workspace invites)
-- Run AFTER the CRM foundation migration (reuses the
-- has_workspace_role RLS pattern and the existing
-- workspace_members / profiles tables).
--
-- Invite flow: an owner/admin creates an invite row with a
-- random token and shares /join/<token>. The invitee's side
-- never touches the tables directly — two SECURITY DEFINER
-- functions (get_invite_preview / accept_workspace_invite)
-- are the only public surface.
-- =========================================================

-- 1. WORKSPACE INVITES
CREATE TABLE IF NOT EXISTS public.workspace_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('admin', 'manager', 'member', 'client')),
  token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_invites_workspace_idx
  ON public.workspace_invites(workspace_id);

-- =========================================================
-- ROW LEVEL SECURITY — same has_workspace_role pattern as
-- the other modules:
-- - SELECT: owner / admin / manager (members can see the
--   team list from workspace_members, not the invite table)
-- - INSERT / UPDATE / DELETE: owner / admin only
-- No anon policies: the public join page uses the RPCs.
-- =========================================================

ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS invites_select ON public.workspace_invites';
  EXECUTE 'DROP POLICY IF EXISTS invites_insert ON public.workspace_invites';
  EXECUTE 'DROP POLICY IF EXISTS invites_update ON public.workspace_invites';
  EXECUTE 'DROP POLICY IF EXISTS invites_delete ON public.workspace_invites';

  EXECUTE
    'CREATE POLICY invites_select ON public.workspace_invites
     FOR SELECT TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'', ''manager'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY invites_insert ON public.workspace_invites
     FOR INSERT TO authenticated
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY invites_update ON public.workspace_invites
     FOR UPDATE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'']::text[]
     ))
     WITH CHECK (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'']::text[]
     ))';

  EXECUTE
    'CREATE POLICY invites_delete ON public.workspace_invites
     FOR DELETE TO authenticated
     USING (public.has_workspace_role(
       workspace_id,
       ARRAY[''owner'', ''admin'']::text[]
     ))';
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.workspace_invites
TO authenticated;

-- =========================================================
-- WORKSPACE_MEMBERS ADMIN POLICIES (additive, only if
-- missing): the Team page lets owners/admins change roles
-- and remove members, which needs UPDATE/DELETE policies
-- scoped to their own workspace. Existing policies are
-- never touched — pg_policies is checked first so re-runs
-- and pre-existing setups stay duplicate-free.
-- =========================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'workspace_members'
      AND policyname = 'members_update_by_admins'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'workspace_members'
      AND cmd = 'UPDATE'
      AND qual ILIKE '%has_workspace_role%'
      AND qual ILIKE '%owner%'
      AND qual ILIKE '%admin%'
  ) THEN
    EXECUTE
      'CREATE POLICY members_update_by_admins ON public.workspace_members
       FOR UPDATE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'']::text[]
       ))
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'']::text[]
       ))';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'workspace_members'
      AND policyname = 'members_delete_by_admins'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'workspace_members'
      AND cmd = 'DELETE'
      AND qual ILIKE '%has_workspace_role%'
      AND qual ILIKE '%owner%'
      AND qual ILIKE '%admin%'
  ) THEN
    EXECUTE
      'CREATE POLICY members_delete_by_admins ON public.workspace_members
       FOR DELETE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'']::text[]
       ))';
  END IF;
END;
$$;

-- =========================================================
-- INVITE PREVIEW — the only thing the public /join page may
-- see before accepting: workspace name, offered role, and
-- whether the invite is usable. NULL for unknown tokens.
-- The invited email is never exposed.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_invite_preview(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite public.workspace_invites%ROWTYPE;
  v_workspace_name TEXT;
BEGIN
  SELECT * INTO v_invite
  FROM public.workspace_invites
  WHERE token = p_token;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT name INTO v_workspace_name
  FROM public.workspaces
  WHERE id = v_invite.workspace_id;

  RETURN jsonb_build_object(
    'workspace_name', v_workspace_name,
    'role', v_invite.role,
    'status', v_invite.status,
    'expired', v_invite.expires_at < now()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_invite_preview(UUID) TO anon, authenticated;

-- =========================================================
-- ACCEPT INVITE — signed-in users only.
-- - Verifies the invite email against the caller's own
--   auth email (read from auth.users inside the definer;
--   the caller cannot spoof it).
-- - Existing members get 'already_member' with NO changes
--   (the invite is left untouched).
-- - On success the membership row is inserted and the
--   invite is marked accepted in the same transaction.
-- =========================================================

CREATE OR REPLACE FUNCTION public.accept_workspace_invite(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_invite public.workspace_invites%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  SELECT * INTO v_invite
  FROM public.workspace_invites
  WHERE token = p_token;

  IF NOT FOUND OR v_invite.status = 'accepted' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_invite.status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'revoked');
  END IF;

  IF v_invite.expires_at < now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'expired');
  END IF;

  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;

  IF v_user_email IS NULL
     OR lower(v_user_email) <> lower(v_invite.email) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'email_mismatch');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = v_invite.workspace_id
      AND user_id = v_user_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_member');
  END IF;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_invite.workspace_id, v_user_id, v_invite.role);

  UPDATE public.workspace_invites
  SET status = 'accepted',
      accepted_by = v_user_id,
      accepted_at = now()
  WHERE id = v_invite.id;

  RETURN jsonb_build_object('ok', true, 'workspace_id', v_invite.workspace_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_workspace_invite(UUID) TO authenticated;

-- =========================================================
-- END TEAM MANAGEMENT
-- =========================================================
