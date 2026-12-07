import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Site, SitePage } from "@/types/control/pages";
import { deletePage, updatePage } from "../actions";
import type { FormOption } from "../section-editor";
import PageBuilder from "../page-builder";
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
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Page saved.
        </div>
      )}

      <form action={updatePage}>
        <input type="hidden" name="id" value={page.id} />
        <PageBuilder
          initialSections={sections}
          forms={forms}
          pageTitle={page.title}
          pageSlug={page.slug}
          pagePublished={page.is_published}
          siteName={site?.name ?? ""}
          sitePublished={site?.is_published ?? false}
          siteAccent={site?.theme?.primary_color}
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
          <button type="submit" className={ui.btnDanger}>
            Delete page
          </button>
        </form>
      </section>
    </main>
  );
}
