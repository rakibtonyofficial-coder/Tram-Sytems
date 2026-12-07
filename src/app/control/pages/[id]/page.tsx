import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Site, SitePage } from "@/types/control/pages";
import { deletePage, updatePage } from "../actions";
import SectionEditor, { type FormOption } from "../section-editor";
import ui from "../../ui/ui.module.css";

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
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>{page.title}</h1>
          <p className={ui.subtitle}>
            {`Page on ${site?.name ?? "unknown site"} · ${context.workspace.name}`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/pages" className={ui.btnGhost}>
            ← All pages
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
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Page saved.
        </div>
      )}

      <section className={ui.panel}>
        <div className={ui.toolbar} style={{ marginBottom: 18 }}>
          {isLive ? (
            <span className={`${ui.badge} ${ui.badgeGreen}`}>Live</span>
          ) : page.is_published ? (
            <span className={`${ui.badge} ${ui.badgeAmber}`}>
              Published (site is draft)
            </span>
          ) : (
            <span className={ui.badge}>Draft</span>
          )}
          {isLive ? (
            <span className={ui.linkRow}>
              <span className={ui.cellMuted}>Public link:</span>
              <span className={ui.mono}>/p/{page.slug}</span>
            </span>
          ) : (
            <span className={ui.cellMuted}>
              Publish both this page and its site to make the public link work.
            </span>
          )}
        </div>

        <form action={updatePage} className={ui.form}>
          <input type="hidden" name="id" value={page.id} />
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Page title *</span>
              <input
                className={ui.input}
                name="title"
                defaultValue={page.title}
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Slug *</span>
              <input
                className={ui.input}
                name="slug"
                defaultValue={page.slug}
                required
              />
            </label>
          </div>

          <label className={ui.checkbox}>
            <input
              type="checkbox"
              name="is_published"
              defaultChecked={page.is_published}
            />
            Page is published
          </label>

          <hr className={ui.divider} />
          <div>
            <h3 className={ui.panelTitle}>Sections</h3>
            <p className={ui.panelHint}>
              Stack the blocks that make up this page, in order.
            </p>
          </div>
          <SectionEditor initialSections={sections} forms={forms} />

          <div>
            <button type="submit" className={ui.btnPrimary}>
              Save page
            </button>
          </div>
        </form>
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Danger zone</h2>
        <p className={ui.panelHint}>
          Deleting this page removes it and its view history. The site and other
          pages are not affected.
        </p>
        <form action={deletePage}>
          <input type="hidden" name="id" value={page.id} />
          <button type="submit" className={ui.btnDanger}>
            Delete page
          </button>
        </form>
      </section>
    </main>
  );
}
