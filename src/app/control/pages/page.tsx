import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import {
  SECTION_TYPES,
  type Site,
  type SitePage,
} from "@/types/control/pages";
import {
  createPage,
  createPageFromTemplate,
  createSite,
  deleteSite,
  updateSite,
} from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type PageRow = SitePage & {
  sites: { name: string } | null;
};

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-name": "Please give the site a name.",
  "missing-fields": "Please choose a site and give the page a title.",
};

export default async function PagesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data: sitesData, error } = await supabase
    .from("sites")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: true })
    .limit(100);

  const sites = (sitesData ?? []) as Site[];

  const { data: pagesData } = await supabase
    .from("site_pages")
    .select("*, sites(name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const pages = (pagesData ?? []) as PageRow[];

  // View counts per page: one query, grouped in memory.
  const { data: viewRows } = await supabase
    .from("page_views")
    .select("site_page_id")
    .eq("workspace_id", context.workspace.id)
    .not("site_page_id", "is", null);

  const viewCounts = new Map<string, number>();
  for (const row of viewRows ?? []) {
    if (row.site_page_id) {
      viewCounts.set(row.site_page_id, (viewCounts.get(row.site_page_id) ?? 0) + 1);
    }
  }

  const siteById = new Map(sites.map((site) => [site.id, site]));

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
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Saved.
        </div>
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Sites</h2>
        <p className={ui.panelHint}>
          Pages live under a site, and a site must be published (along with the
          page) before its pages are public. Deleting a site also deletes its
          pages.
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
          <div>
            {sites.map((site) => (
              <div key={site.id}>
                <div className={ui.listRow}>
                  <div className={ui.linkRow}>
                    <span
                      aria-hidden
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 999,
                        flexShrink: 0,
                        background: site.theme?.primary_color || "#ef4444",
                        boxShadow: "0 0 0 3px rgba(255,255,255,0.06)",
                      }}
                    />
                    <div>
                      <p className={ui.cardTitle}>{site.name}</p>
                      <p className={ui.cardMeta}>/{site.slug}</p>
                    </div>
                  </div>
                  <div className={ui.linkRow}>
                    {site.is_published ? (
                      <span className={`${ui.badge} ${ui.badgeGreen}`}>Published</span>
                    ) : (
                      <span className={ui.badge}>Draft</span>
                    )}
                    <form action={deleteSite}>
                      <input type="hidden" name="id" value={site.id} />
                      <button
                        type="submit"
                        className={`${ui.btnDanger} ${ui.btnSmall}`}
                      >
                        Delete site
                      </button>
                    </form>
                  </div>
                </div>

                <form
                  action={updateSite}
                  className={ui.form}
                  style={{ padding: "16px 4px 20px" }}
                >
                  <input type="hidden" name="id" value={site.id} />
                  <div className={ui.formRow}>
                    <label className={ui.field}>
                      <span className={ui.label}>Site name *</span>
                      <input
                        className={ui.input}
                        name="name"
                        defaultValue={site.name}
                        required
                      />
                    </label>
                    <label className={ui.field}>
                      <span className={ui.label}>Slug *</span>
                      <input
                        className={ui.input}
                        name="slug"
                        defaultValue={site.slug}
                        required
                      />
                    </label>
                    <label className={ui.field}>
                      <span className={ui.label}>Primary colour</span>
                      <input
                        className={ui.input}
                        name="primary_color"
                        defaultValue={site.theme?.primary_color ?? ""}
                        placeholder="#ef4444"
                      />
                    </label>
                  </div>
                  <div className={ui.toolbar}>
                    <label className={ui.checkbox}>
                      <input
                        type="checkbox"
                        name="is_published"
                        defaultChecked={site.is_published}
                      />
                      Site is published
                    </label>
                    <span className={ui.grow} />
                    <button
                      type="submit"
                      className={`${ui.btnPrimary} ${ui.btnSmall}`}
                    >
                      Save site
                    </button>
                  </div>
                </form>
              </div>
            ))}
          </div>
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
                placeholder="#ef4444"
              />
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create site
            </button>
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
          </p>
        ) : (
          <div className={ui.grid3}>
            {PAGE_TEMPLATES.map((template) => {
              const blockLabels = Array.from(
                new Set(
                  template
                    .build()
                    .map(
                      (section) =>
                        SECTION_TYPES.find(
                          (entry) => entry.value === section.type
                        )?.label ?? section.type
                    )
                )
              );
              return (
                <div
                  key={template.id}
                  className={ui.card}
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                >
                  <p className={ui.cardTitle} style={{ margin: 0 }}>
                    {template.name}
                  </p>
                  <p className={ui.cardMeta} style={{ margin: 0 }}>
                    For: {template.audience}
                  </p>
                  <p className={ui.cardMeta} style={{ margin: 0 }}>
                    {template.description}
                  </p>
                  <div
                    className={ui.linkRow}
                    style={{ flexWrap: "wrap", gap: 6 }}
                  >
                    {blockLabels.map((label) => (
                      <span key={label} className={ui.badge}>
                        {label}
                      </span>
                    ))}
                  </div>
                  <form
                    action={createPageFromTemplate}
                    className={ui.form}
                    style={{ marginTop: "auto" }}
                  >
                    <input type="hidden" name="template" value={template.id} />
                    <label className={ui.field}>
                      <span className={ui.label}>Site</span>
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
                    <div>
                      <button type="submit" className={ui.btnPrimary}>
                        Use this template
                      </button>
                    </div>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Pages</h2>
        <p className={ui.panelHint}>
          Every page is built from sections and gets a public link once it and
          its site are published.
        </p>

        {pages.length === 0 ? (
          <div className={ui.empty}>
            <p className={ui.emptyTitle}>No pages yet</p>
            <p className={ui.emptyText}>
              Create the first one below from a template.
            </p>
          </div>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Site</th>
                  <th>Status</th>
                  <th>Views</th>
                  <th>Public link</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => {
                  const site = siteById.get(page.site_id);
                  const isLive = page.is_published && site?.is_published;
                  return (
                    <tr key={page.id}>
                      <td>
                        <Link href={`/control/pages/${page.id}`}>{page.title}</Link>
                        <div className={ui.cellMuted}>/{page.slug}</div>
                      </td>
                      <td>{page.sites?.name ?? site?.name ?? "—"}</td>
                      <td>
                        {isLive ? (
                          <span className={`${ui.badge} ${ui.badgeGreen}`}>Live</span>
                        ) : page.is_published ? (
                          <span className={`${ui.badge} ${ui.badgeAmber}`}>
                            Site is draft
                          </span>
                        ) : (
                          <span className={ui.badge}>Draft</span>
                        )}
                      </td>
                      <td>{viewCounts.get(page.id) ?? 0}</td>
                      <td>
                        {isLive ? (
                          <span className={ui.mono}>/p/{page.slug}</span>
                        ) : (
                          <span className={ui.cellMuted}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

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
                      style={{ accentColor: "#ef4444", width: 16, height: 16 }}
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
              <button type="submit" className={ui.btnPrimary}>
                Create page
              </button>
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
