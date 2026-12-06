import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import type { Site, SitePage } from "@/types/control/pages";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { createPage, createSite, deleteSite, updateSite } from "./actions";
import styles from "../crm/crm.module.css";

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
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Websites"
        title="Pages & Sites"
        subtitle={`${pages.length} page${pages.length === 1 ? "" : "s"} across ${sites.length} site${sites.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong saving. Please check the fields and try again."}
        </div>
      )}
      {params.saved && (
        <div
          className={styles.notice}
          style={{
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Saved.
        </div>
      )}

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Sites</h2>
        {sites.length === 0 && !error ? (
          <div className={styles.empty}>
            No sites yet. Create one below — pages live under a site, and a site
            must be published (along with the page) before its pages are public.
          </div>
        ) : (
          <div className={styles.timeline}>
            {sites.map((site) => (
              <div key={site.id} className={styles.timelineItem}>
                <form action={updateSite}>
                  <input type="hidden" name="id" value={site.id} />
                  <div className={styles.formGrid}>
                    <label className={styles.field}>
                      Site name *
                      <input
                        className={styles.input}
                        name="name"
                        defaultValue={site.name}
                        required
                      />
                    </label>
                    <label className={styles.field}>
                      Slug *
                      <input
                        className={styles.input}
                        name="slug"
                        defaultValue={site.slug}
                        required
                      />
                    </label>
                    <label className={styles.field}>
                      Primary colour
                      <input
                        className={styles.input}
                        name="primary_color"
                        defaultValue={site.theme?.primary_color ?? ""}
                        placeholder="#8b5cf6"
                      />
                    </label>
                  </div>
                  <div className={styles.toolbar} style={{ marginTop: 10 }}>
                    <label
                      className={styles.muted}
                      style={{ display: "flex", gap: 6, alignItems: "center" }}
                    >
                      <input
                        type="checkbox"
                        name="is_published"
                        defaultChecked={site.is_published}
                      />
                      Site is published
                    </label>
                    <span className={styles.badge}>
                      {site.is_published ? "Published" : "Draft"}
                    </span>
                    <button type="submit" className={styles.button}>
                      Save site
                    </button>
                  </div>
                </form>
                <form action={deleteSite} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={site.id} />
                  <button type="submit" className={styles.buttonSecondary}>
                    Delete site (and its pages)
                  </button>
                </form>
              </div>
            ))}
          </div>
        )}

        <h3 style={{ margin: "20px 0 10px" }}>Create a site</h3>
        <form action={createSite}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Site name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Slug (optional)
              <input
                className={styles.input}
                name="slug"
                placeholder="auto from name"
              />
            </label>
            <label className={styles.field}>
              Primary colour
              <input
                className={styles.input}
                name="primary_color"
                placeholder="#8b5cf6"
              />
            </label>
          </div>
          <button type="submit" className={styles.button}>
            Create site
          </button>
        </form>
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Pages</h2>
        {pages.length === 0 ? (
          <div className={styles.empty}>
            No pages yet. Create the first one below from a template.
          </div>
        ) : (
          <table className={styles.table}>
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
                      <div className={styles.muted}>/{page.slug}</div>
                    </td>
                    <td>{page.sites?.name ?? site?.name ?? "—"}</td>
                    <td>
                      <span className={styles.badge}>
                        {isLive
                          ? "Live"
                          : page.is_published
                            ? "Page published (site is draft)"
                            : "Draft"}
                      </span>
                    </td>
                    <td>{viewCounts.get(page.id) ?? 0}</td>
                    <td>
                      {isLive ? (
                        <input
                          className={styles.input}
                          readOnly
                          value={`/p/${page.slug}`}
                          style={{ width: 170 }}
                          aria-label={`Public link for ${page.title}`}
                        />
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <h3 style={{ margin: "20px 0 10px" }}>Create a page</h3>
        {sites.length === 0 ? (
          <p className={styles.muted}>Create a site first, then add pages to it.</p>
        ) : (
          <form action={createPage}>
            <div className={styles.formGrid}>
              <label className={styles.field}>
                Site *
                <select className={styles.select} name="site_id" required defaultValue={sites[0].id}>
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Template *
                <select className={styles.select} name="template" required defaultValue={PAGE_TEMPLATES[0].id}>
                  {PAGE_TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} — {template.description}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Page title *
                <input className={styles.input} name="title" required />
              </label>
              <label className={styles.field}>
                Slug (optional)
                <input
                  className={styles.input}
                  name="slug"
                  placeholder="auto from title"
                />
              </label>
            </div>
            <button type="submit" className={styles.button}>
              Create page
            </button>
            <p className={styles.muted} style={{ margin: "10px 0 0" }}>
              You will land on the page editor to customise the sections.
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
