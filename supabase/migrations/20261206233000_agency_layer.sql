-- =========================================================
-- TRAM CONTROL — AGENCY LAYER
-- Adds the Agency -> Sub-account hierarchy on top of workspaces.
--
-- Model:
--   agencies          the seller (Tram Systems). One row for Tram.
--   agency_members    who on the agency team can act at agency level.
--   workspaces        a workspace is a SUB-ACCOUNT. It gains:
--                       agency_id        -> which agency owns/manages it
--                       is_agency_home   -> true only for the agency's own
--                                           internal workspace (Tram itself)
--
-- Existing workspace RLS is unchanged. Agency members additionally get
-- read access across the workspaces that belong to their agency, so the
-- agency can list, open and support every client sub-account.
--
-- Run AFTER the workspace foundation and the CRM foundation migration.
-- =========================================================

-- 1. AGENCIES
CREATE TABLE IF NOT EXISTS public.agencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. AGENCY MEMBERS
CREATE TABLE IF NOT EXISTS public.agency_members (
  agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, user_id)
);

CREATE INDEX IF NOT EXISTS agency_members_user_idx
  ON public.agency_members(user_id);

-- 3. WORKSPACES BECOME SUB-ACCOUNTS
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.agencies(id) ON DELETE SET NULL;

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS is_agency_home BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS workspaces_agency_idx
  ON public.workspaces(agency_id);

-- 4. HELPER: does the current user hold an agency role?
-- Mirrors the existing public.has_workspace_role() pattern.
CREATE OR REPLACE FUNCTION public.has_agency_role(
  target_agency_id UUID,
  allowed_roles TEXT[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.agency_members am
    WHERE am.agency_id = target_agency_id
      AND am.user_id = auth.uid()
      AND am.role = ANY (allowed_roles)
  );
$$;

-- 5. UPDATED_AT TRIGGER FOR AGENCIES
DROP TRIGGER IF EXISTS set_updated_at ON public.agencies;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.agencies
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- 6. ROW LEVEL SECURITY
ALTER TABLE public.agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agency_select ON public.agencies;
CREATE POLICY agency_select ON public.agencies
  FOR SELECT TO authenticated
  USING (public.has_agency_role(id, ARRAY['owner', 'admin', 'member']::text[]));

DROP POLICY IF EXISTS agency_insert ON public.agencies;
CREATE POLICY agency_insert ON public.agencies
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS agency_update ON public.agencies;
CREATE POLICY agency_update ON public.agencies
  FOR UPDATE TO authenticated
  USING (public.has_agency_role(id, ARRAY['owner', 'admin']::text[]))
  WITH CHECK (public.has_agency_role(id, ARRAY['owner', 'admin']::text[]));

DROP POLICY IF EXISTS agency_members_select ON public.agency_members;
CREATE POLICY agency_members_select ON public.agency_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_agency_role(agency_id, ARRAY['owner', 'admin', 'member']::text[])
  );

DROP POLICY IF EXISTS agency_members_insert ON public.agency_members;
CREATE POLICY agency_members_insert ON public.agency_members
  FOR INSERT TO authenticated
  WITH CHECK (
    -- The creator of an agency automatically becomes its owner.
    (
      user_id = auth.uid()
      AND role = 'owner'
      AND EXISTS (
        SELECT 1 FROM public.agencies a
        WHERE a.id = agency_id AND a.created_by = auth.uid()
      )
    )
    OR public.has_agency_role(agency_id, ARRAY['owner', 'admin']::text[])
  );

DROP POLICY IF EXISTS agency_members_update ON public.agency_members;
CREATE POLICY agency_members_update ON public.agency_members
  FOR UPDATE TO authenticated
  USING (public.has_agency_role(agency_id, ARRAY['owner', 'admin']::text[]))
  WITH CHECK (public.has_agency_role(agency_id, ARRAY['owner', 'admin']::text[]));

DROP POLICY IF EXISTS agency_members_delete ON public.agency_members;
CREATE POLICY agency_members_delete ON public.agency_members
  FOR DELETE TO authenticated
  USING (public.has_agency_role(agency_id, ARRAY['owner', 'admin']::text[]));

-- Agency staff can SEE every sub-account workspace of their agency.
-- (Their existing workspace-level policies still govern their own workspace;
--  this policy is additive for SELECT only. Writes inside a client
--  sub-account still require a workspace role in that workspace, until a
--  later support-access feature is designed.)
DROP POLICY IF EXISTS workspace_agency_select ON public.workspaces;
CREATE POLICY workspace_agency_select ON public.workspaces
  FOR SELECT TO authenticated
  USING (
    agency_id IS NOT NULL
    AND public.has_agency_role(agency_id, ARRAY['owner', 'admin', 'member']::text[])
  );

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.agencies, public.agency_members
TO authenticated;

-- =========================================================
-- 7. ONE-TIME SETUP FOR TRAM SYSTEMS (run manually, then delete or leave;
--    it is idempotent). Creates the Tram agency, makes the current user
--    its owner, and attaches the existing Tram workspace as agency home.
--    >>> Run this block signed in as Fahim's Supabase user, or replace
--    >>> auth.uid() with his user id.
-- =========================================================
-- INSERT INTO public.agencies (name, slug, created_by)
-- VALUES ('Tram Systems', 'tram-systems', auth.uid())
-- ON CONFLICT (slug) DO NOTHING;
--
-- INSERT INTO public.agency_members (agency_id, user_id, role)
-- SELECT id, created_by, 'owner' FROM public.agencies WHERE slug = 'tram-systems'
-- ON CONFLICT DO NOTHING;
--
-- UPDATE public.workspaces w
-- SET agency_id = a.id, is_agency_home = true
-- FROM public.agencies a
-- WHERE a.slug = 'tram-systems'
--   AND w.slug = 'tram-systems'
--   AND w.agency_id IS NULL;

-- =========================================================
-- END AGENCY LAYER
-- =========================================================
