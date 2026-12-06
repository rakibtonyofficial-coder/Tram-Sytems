-- =========================================================
-- TRAM CONTROL — PAGES & FUNNELS (Master Plan Module H, Step 1)
-- Run AFTER the forms migration (reuses crm_set_updated_at
-- and the has_workspace_role RLS pattern).
--
-- A page / funnel step is a stack of sections stored as a
-- JSONB array of {id, type, props}. Section types: hero,
-- richtext, features, testimonials, pricing, faq, cta, form.
--
-- Public access: anonymous visitors never touch the tables.
-- SECURITY DEFINER functions (get_public_page /
-- get_public_funnel / record_page_view) are the only public
-- surface, granted to anon + authenticated. Form sections on
-- public pages reuse the forms module's get_public_form /
-- submit_public_form RPCs. No anon policies anywhere.
--
-- NOTE on slugs: public page URLs are /p/<slug> and public
-- funnel URLs are /go/<slug>, resolved by slug alone — so
-- site slugs, page slugs and funnel slugs are each GLOBALLY
-- unique (enforced with unique indexes below), on top of the
-- workspace-scoped unique constraints.
-- =========================================================

-- 1. SITES
-- theme: JSONB object {primary_color text}
CREATE TABLE IF NOT EXISTS public.sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  theme JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug),
  UNIQUE (workspace_id, id)
);

-- 2. SITE PAGES
-- sections: JSONB array of {id, type, props}
CREATE TABLE IF NOT EXISTS public.site_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug),
  UNIQUE (workspace_id, id)
);

-- 3. FUNNELS
-- theme: JSONB object {primary_color text} (same shape as sites)
CREATE TABLE IF NOT EXISTS public.funnels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  theme JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug),
  UNIQUE (workspace_id, id)
);

-- 4. FUNNEL STEPS
-- sections: JSONB array of {id, type, props} (same model as pages)
CREATE TABLE IF NOT EXISTS public.funnel_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  funnel_id UUID NOT NULL REFERENCES public.funnels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. PAGE VIEWS — simple view log; counts are computed from it.
CREATE TABLE IF NOT EXISTS public.page_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  site_page_id UUID REFERENCES public.site_pages(id) ON DELETE SET NULL,
  funnel_step_id UUID REFERENCES public.funnel_steps(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =========================================================
-- INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS sites_workspace_idx
  ON public.sites(workspace_id);

-- Globally unique: /p/<site pages> and site slugs resolve by slug alone.
CREATE UNIQUE INDEX IF NOT EXISTS sites_slug_global_unique
  ON public.sites(slug);

CREATE INDEX IF NOT EXISTS site_pages_workspace_idx
  ON public.site_pages(workspace_id);

CREATE INDEX IF NOT EXISTS site_pages_site_idx
  ON public.site_pages(site_id);

CREATE UNIQUE INDEX IF NOT EXISTS site_pages_slug_global_unique
  ON public.site_pages(slug);

CREATE INDEX IF NOT EXISTS funnels_workspace_idx
  ON public.funnels(workspace_id);

-- Globally unique: /go/<slug> resolves by slug alone.
CREATE UNIQUE INDEX IF NOT EXISTS funnels_slug_global_unique
  ON public.funnels(slug);

CREATE INDEX IF NOT EXISTS funnel_steps_funnel_idx
  ON public.funnel_steps(funnel_id);

CREATE INDEX IF NOT EXISTS funnel_steps_workspace_idx
  ON public.funnel_steps(workspace_id);

CREATE INDEX IF NOT EXISTS page_views_workspace_idx
  ON public.page_views(workspace_id);

CREATE INDEX IF NOT EXISTS page_views_page_idx
  ON public.page_views(site_page_id);

CREATE INDEX IF NOT EXISTS page_views_step_idx
  ON public.page_views(funnel_step_id);

-- =========================================================
-- UPDATED_AT TRIGGERS (reuses the CRM foundation function)
-- =========================================================

DROP TRIGGER IF EXISTS set_updated_at ON public.sites;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.site_pages;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.site_pages
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.funnels;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.funnels
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

DROP TRIGGER IF EXISTS set_updated_at ON public.funnel_steps;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.funnel_steps
  FOR EACH ROW EXECUTE FUNCTION public.crm_set_updated_at();

-- =========================================================
-- ROW LEVEL SECURITY — same pattern as forms/projects:
-- internal roles only (owner, admin, manager, member),
-- delete restricted to owner/admin/manager.
-- NO policies for anon: public reads/writes go through the
-- SECURITY DEFINER functions below.
-- =========================================================

ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['sites', 'site_pages', 'funnels', 'funnel_steps', 'page_views']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS crm_select ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_insert ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_update ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS crm_delete ON public.%I', table_name);

    EXECUTE format(
      'CREATE POLICY crm_select ON public.%I
       FOR SELECT TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_insert ON public.%I
       FOR INSERT TO authenticated
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_update ON public.%I
       FOR UPDATE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))
       WITH CHECK (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'', ''member'']::text[]
       ))',
      table_name
    );

    EXECUTE format(
      'CREATE POLICY crm_delete ON public.%I
       FOR DELETE TO authenticated
       USING (public.has_workspace_role(
         workspace_id,
         ARRAY[''owner'', ''admin'', ''manager'']::text[]
       ))',
      table_name
    );
  END LOOP;
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.sites, public.site_pages, public.funnels, public.funnel_steps, public.page_views
TO authenticated;

-- =========================================================
-- PUBLIC PAGE READ — /p/<slug>. Returns the page only when
-- BOTH the page and its site are published. NULL otherwise.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_public_page(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'id', p.id,
    'site_name', s.name,
    'theme', COALESCE(s.theme, '{}'::jsonb),
    'title', p.title,
    'sections', COALESCE(p.sections, '[]'::jsonb)
  )
  INTO v_result
  FROM public.site_pages p
  JOIN public.sites s ON s.id = p.site_id
  WHERE p.slug = p_slug
    AND p.is_published = true
    AND s.is_published = true;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_page(TEXT) TO anon, authenticated;

-- =========================================================
-- PUBLIC FUNNEL READ — /go/<slug>. Returns the funnel with
-- all steps (ordered) only when published. NULL otherwise.
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_public_funnel(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_funnel public.funnels%ROWTYPE;
  v_steps JSONB;
BEGIN
  SELECT * INTO v_funnel
  FROM public.funnels
  WHERE slug = p_slug AND is_published = true;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', fs.id,
        'name', fs.name,
        'sections', COALESCE(fs.sections, '[]'::jsonb)
      )
      ORDER BY fs.sort_order, fs.created_at
    ),
    '[]'::jsonb
  )
  INTO v_steps
  FROM public.funnel_steps fs
  WHERE fs.funnel_id = v_funnel.id;

  RETURN jsonb_build_object(
    'id', v_funnel.id,
    'name', v_funnel.name,
    'theme', COALESCE(v_funnel.theme, '{}'::jsonb),
    'steps', v_steps
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_funnel(TEXT) TO anon, authenticated;

-- =========================================================
-- RECORD A PUBLIC VIEW — fire-and-forget from the public
-- pages. Resolves the workspace from the page or step; a
-- view for an unknown id is silently ignored.
-- =========================================================

CREATE OR REPLACE FUNCTION public.record_page_view(p_page_id UUID, p_step_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace_id UUID := NULL;
  v_page_id UUID := NULL;
  v_step_id UUID := NULL;
BEGIN
  IF p_page_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.site_pages
    WHERE id = p_page_id;

    IF v_workspace_id IS NOT NULL THEN
      v_page_id := p_page_id;
    END IF;
  ELSIF p_step_id IS NOT NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.funnel_steps
    WHERE id = p_step_id;

    IF v_workspace_id IS NOT NULL THEN
      v_step_id := p_step_id;
    END IF;
  END IF;

  IF v_workspace_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.page_views (workspace_id, site_page_id, funnel_step_id)
  VALUES (v_workspace_id, v_page_id, v_step_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_page_view(UUID, UUID) TO anon, authenticated;

-- =========================================================
-- END PAGES & FUNNELS
-- =========================================================
