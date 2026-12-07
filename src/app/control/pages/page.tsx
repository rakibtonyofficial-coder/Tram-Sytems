import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import { createPage, createSite } from "./actions";
import PagesClient, { type PageListRow, type SiteLiteMap } from "./pages-client";
import SitesClient, {
  type PageLite,
  type SiteListRow,
} from "./sites-client";
import TemplateCard, { type SiteOption } from "./template-card";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-name": "Please give the site a name.",
  "missing-fields": "Please choose a site and give the page a title.",
};

const SITE_COLUMNS = "id, name, slug, theme, is_published, updated_at";
const PAGE_COLUMNS = "id, site_id, title, slug, is_published, updated_at";

/**
 * Websites list (GHL-style): sites with inline page expansion and
 * optimistic publish toggles, a pages table with row quick
 * actions, the template strip and the create forms. Data loads as
 * ONE parallel wave (sites + pages, narrowed columns — the heavy
 * sections JSON is never fetched for a list), then a single
 * dependent wave counts views for just the listed pages.
 */
export default async function PagesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const [sitesResult, pagesResult] = await Promise.all([
    supabase
      .from("sites")
      .select(SITE_COLUMNS)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(100),
    supabase
      .from("site_pages")
      .select(PAGE_COLUMNS)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const error = sitesResult.error;
  const sites = (sitesResult.data ?? []) as unknown as SiteListRow[];
  const pages = (pagesResult.data ?? []) as unknown as PageListRow[];

  // View counts for the listed pages only: one scoped query,
  // grouped in memory (previously every view row in the workspace).
  const viewCounts: Record<string, number> = {};
  if (pages.length > 0) {
    const { data: viewRows } = await supabase
      .from("page_views")
      .select("site_page_id")
      .eq("workspace_id", workspaceId)
      .in(
        "site_page_id",
        pages.map((page) => page.id)
      );
    for (const row of viewRows ?? []) {
      if (row.site_page_id) {
        viewCounts[row.site_page_id] = (viewCounts[row.site_page_id] ?? 0) + 1;
      }
    }
  }

  const sitesById: SiteLiteMap = {};
  for (const site of sites) {
    sitesById[site.id] = { name: site.name, is_published: site.is_published };
  }

  const pagesBySite: Record<string, PageLite[]> = {};
  const siteViews: Record<string, number> = {};
  for (const page of pages) {
    const views = viewCounts[page.id] ?? 0;
    (pagesBySite[page.site_id] ??= []).push({
      id: page.id,
      title: page.title,
      slug: page.slug,
      is_published: page.is_published,
      updated_at: page.updated_at,
      views,
    });
    siteViews[page.site_id] = (siteViews[page.site_id] ?? 0) + views;
  }

  const siteOptions: SiteOption[] = sites.map((site) => ({
    id: site.id,
    name: site.name,
  }));

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>
            Pages &amp; <em>Sites</em>
          </h1>
          <p className={ui.subtitle}>
            {`${pages.length} page${pages.length === 1 ? "" : "s"} across ${sites.length} site${sites.length === 1 ? "" : "s"} in ${context.workspace.name}`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/websites" className={ui.btnGhost}>
            ← Websites hub
          </Link>
          <Link href="/control/pages/templates" className={ui.btnPrimary}>
            Browse templates
          </Link>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then reload
          this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong saving. Please check the fields and try again."}
        </div>
      )}
      {params.saved && (
        <div
          className={ui.notice}
          style={{
            borderColor: "rgba(18, 128, 92, 0.35)",
            background: "rgba(18, 128, 92, 0.08)",
            color: "#12805C",
          }}
        >
          Saved.
        </div>
      )}

      <section className={ui.panel} id="create-site">
        <h2 className={ui.panelTitle}>Sites</h2>
        <p className={ui.panelHint}>
          Pages live under a site, and a site must be published (along with the
          page) before its pages are public. Click a site to see its pages and
          settings; the Published pill flips instantly. Deleting a site also
          deletes its pages.
        </p>

        {sites.length === 0 && !error ? (
          <div className={ui.empty}>
            <p className={ui.emptyTitle}>No sites yet</p>
            <p className={ui.emptyText}>
              Create one below — pages live under a site, and a site must be
              published (along with the page) before its pages are public.
            </p>
          </div>
        ) : (
          <SitesClient
            sites={sites}
            pagesBySite={pagesBySite}
            siteViews={siteViews}
          />
        )}

        <hr className={ui.divider} />
        <h3 className={ui.panelTitle}>Create a site</h3>
        <p className={ui.panelHint}>A site groups pages under one brand.</p>
        <form action={createSite} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Site name *</span>
              <input className={ui.input} name="name" required />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Slug (optional)</span>
              <input
                className={ui.input}
                name="slug"
                placeholder="auto from name"
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Primary colour</span>
              <input
                className={ui.input}
                name="primary_color"
                placeholder="#C93435"
              />
            </label>
          </div>
          <div>
            <SubmitButton label="Create site" pendingLabel="Creating…" />
          </div>
        </form>
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Start from a template</h2>
        <p className={ui.panelHint}>
          One click creates a draft page filled with the template&apos;s
          sections and opens it in the editor. Templates with a lead form
          capture straight into CRM → Leads once the page and its site are
          published — the public link is /p/&lt;slug&gt; on this app, no custom
          domain needed.
        </p>

        {sites.length === 0 ? (
          <p className={ui.cellMuted}>
            Create a site above first — template pages need a site to live on.
            You can still{" "}
            <Link href="/control/pages/templates">preview every template</Link>{" "}
            in the gallery.
          </p>
        ) : (
          <>
            <div className={ui.grid3}>
              {PAGE_TEMPLATES.slice(0, 3).map((template) => (
                <TemplateCard
                  key={template.id}
                  templateId={template.id}
                  sites={siteOptions}
                />
              ))}
            </div>
            <p style={{ marginTop: 14 }}>
              <Link href="/control/pages/templates">
                See all {PAGE_TEMPLATES.length} templates with full-page
                previews →
              </Link>
            </p>
          </>
        )}
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Pages</h2>
        <p className={ui.panelHint}>
          Every page is built from sections and gets a public link once it and
          its site are published. Publish and delete act instantly.
        </p>

        <PagesClient
          initialPages={pages}
          sitesById={sitesById}
          viewCounts={viewCounts}
        />

        <hr className={ui.divider} />
        <h3 className={ui.panelTitle}>Create a page</h3>
        <p className={ui.panelHint}>
          Start from a template, then customise the sections in the editor.
        </p>
        {sites.length === 0 ? (
          <p className={ui.cellMuted}>Create a site first, then add pages to it.</p>
        ) : (
          <form action={createPage} className={ui.form}>
            <div className={ui.grid3}>
              {PAGE_TEMPLATES.map((template, index) => (
                <label
                  key={template.id}
                  className={ui.card}
                  style={{ cursor: "pointer", display: "block" }}
                >
                  <span
                    className={ui.linkRow}
                    style={{ marginBottom: 6, display: "flex" }}
                  >
                    <input
                      type="radio"
                      name="template"
                      value={template.id}
                      defaultChecked={index === 0}
                      style={{ accentColor: "var(--tc-red)", width: 16, height: 16 }}
                    />
                    <span className={ui.cardTitle} style={{ margin: 0 }}>
                      {template.name}
                    </span>
                  </span>
                  <span className={ui.cardMeta} style={{ display: "block" }}>
                    {template.description}
                  </span>
                </label>
              ))}
            </div>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Site *</span>
                <select
                  className={ui.select}
                  name="site_id"
                  required
                  defaultValue={sites[0].id}
                >
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Page title *</span>
                <input className={ui.input} name="title" required />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Slug (optional)</span>
                <input
                  className={ui.input}
                  name="slug"
                  placeholder="auto from title"
                />
              </label>
            </div>
            <div className={ui.toolbar}>
              <SubmitButton label="Create page" pendingLabel="Creating…" />
              <span className={ui.cellMuted}>
                You will land on the page editor to customise the sections.
              </span>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
