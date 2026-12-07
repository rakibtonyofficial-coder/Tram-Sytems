import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { PageSection, SiteTheme } from "@/types/control/pages";
import { deletePage, updatePage } from "../actions";
import PageBuilder, { type SitePageOption } from "../page-builder";
import SubmitButton from "../../ui/submit-button";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-title": "Please give the page a title.",
};

type PageRow = {
  id: string;
  site_id: string;
  title: string;
  slug: string;
  sections: PageSection[];
  is_published: boolean;
};

type SiteRow = {
  id: string;
  name: string;
  theme: SiteTheme;
  is_published: boolean;
};

/**
 * Page builder host. Loading is two waves: the page alone, then
 * its site and the site's other pages in parallel (both depend on
 * the page's site_id). The form options are NOT fetched here any
 * more — they are only needed when a form block's settings are
 * opened, so the builder loads them on demand via getFormsInline
 * and the common first load is one query lighter.
 */
export default async function PageEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: pageData } = await supabase
    .from("site_pages")
    .select("id, site_id, title, slug, sections, is_published")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!pageData) notFound();
  const page = pageData as unknown as PageRow;
  const sections = Array.isArray(page.sections) ? page.sections : [];

  const [siteResult, siblingsResult] = await Promise.all([
    supabase
      .from("sites")
      .select("id, name, theme, is_published")
      .eq("id", page.site_id)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase
      .from("site_pages")
      .select("id, title, slug, is_published")
      .eq("site_id", page.site_id)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(100),
  ]);

  const site = (siteResult.data ?? null) as unknown as SiteRow | null;
  const sitePages = (siblingsResult.data ?? []) as SitePageOption[];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>{page.title}</h1>
          <p className={ui.subtitle}>
            {`Page on ${site?.name ?? "unknown site"} · ${context.workspace.name} — edit sections on the left, watch the live preview, then save.`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/websites" className={ui.btnGhost}>
            ← Websites
          </Link>
          <Link href="/control/pages" className={ui.btnGhost}>
            All pages
          </Link>
        </div>
      </header>

      {query.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong saving that page. Please check the fields and try again."}
        </div>
      )}
      {query.saved && (
        <div
          className={ui.notice}
          style={{
            borderColor: "rgba(18, 128, 92, 0.35)",
            background: "rgba(18, 128, 92, 0.08)",
            color: "#12805C",
          }}
        >
          Page saved.
        </div>
      )}

      <form action={updatePage}>
        <input type="hidden" name="id" value={page.id} />
        <PageBuilder
          initialSections={sections}
          pageId={page.id}
          pageTitle={page.title}
          pageSlug={page.slug}
          pagePublished={page.is_published}
          siteName={site?.name ?? ""}
          sitePublished={site?.is_published ?? false}
          siteAccent={site?.theme?.primary_color}
          sitePages={sitePages}
        />
      </form>

      <section className={ui.panel} style={{ marginTop: 18 }}>
        <h2 className={ui.panelTitle}>Danger zone</h2>
        <p className={ui.panelHint}>
          Deleting this page removes it and its view history. The site and other
          pages are not affected.
        </p>
        <form action={deletePage}>
          <input type="hidden" name="id" value={page.id} />
          <SubmitButton
            label="Delete page"
            pendingLabel="Deleting…"
            className={ui.btnDanger}
          />
        </form>
      </section>
    </main>
  );
}
