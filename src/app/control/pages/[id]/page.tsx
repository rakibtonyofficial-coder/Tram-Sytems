import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Site, SitePage } from "@/types/control/pages";
import CrmHeader from "../../crm/crm-header";
import { deletePage, updatePage } from "../actions";
import SectionEditor, { type FormOption } from "../section-editor";
import styles from "../../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-title": "Please give the page a title.",
};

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

  const { data: pageData } = await supabase
    .from("site_pages")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!pageData) notFound();
  const page = pageData as SitePage;
  const sections = Array.isArray(page.sections) ? page.sections : [];

  const { data: siteData } = await supabase
    .from("sites")
    .select("*")
    .eq("id", page.site_id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();
  const site = (siteData ?? null) as Site | null;

  const { data: formsData } = await supabase
    .from("forms")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const forms = (formsData ?? []) as FormOption[];

  const isLive = page.is_published && site?.is_published;

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Websites"
        title={page.title}
        subtitle={`Page on ${site?.name ?? "unknown site"} · ${context.workspace.name}`}
      />

      {query.error && (
        <div className={styles.notice}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong saving that page. Please check the fields and try again."}
        </div>
      )}
      {query.saved && (
        <div
          className={styles.notice}
          style={{
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Page saved.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <span className={styles.badge}>
            {isLive ? "Live" : page.is_published ? "Published (site is draft)" : "Draft"}
          </span>
          {isLive ? (
            <>
              <span className={styles.muted}>Public link:</span>
              <input
                className={styles.input}
                readOnly
                value={`/p/${page.slug}`}
                style={{ width: 220 }}
                aria-label="Public page link"
              />
            </>
          ) : (
            <span className={styles.muted}>
              Publish both this page and its site to make the public link work.
            </span>
          )}
          <Link href="/control/pages" className={styles.muted} style={{ marginLeft: "auto" }}>
            ← All pages
          </Link>
        </div>

        <form action={updatePage}>
          <input type="hidden" name="id" value={page.id} />
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Page title *
              <input
                className={styles.input}
                name="title"
                defaultValue={page.title}
                required
              />
            </label>
            <label className={styles.field}>
              Slug *
              <input
                className={styles.input}
                name="slug"
                defaultValue={page.slug}
                required
              />
            </label>
          </div>

          <div className={styles.toolbar}>
            <label
              className={styles.muted}
              style={{ display: "flex", gap: 6, alignItems: "center" }}
            >
              <input
                type="checkbox"
                name="is_published"
                defaultChecked={page.is_published}
              />
              Page is published
            </label>
          </div>

          <h3 style={{ margin: "18px 0 10px" }}>Sections</h3>
          <SectionEditor initialSections={sections} forms={forms} />

          <div style={{ marginTop: 18 }}>
            <button type="submit" className={styles.button}>
              Save page
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Danger zone</h2>
        <p className={styles.muted}>
          Deleting this page removes it and its view history. The site and other pages are not affected.
        </p>
        <form action={deletePage}>
          <input type="hidden" name="id" value={page.id} />
          <button type="submit" className={styles.buttonSecondary}>
            Delete page
          </button>
        </form>
      </section>
    </main>
  );
}
