import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import type { SiteOption } from "../template-card";
import GalleryClient from "./gallery-client";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * Template gallery: GHL-style picker with category chips and
 * search (client-side, zero extra requests) and lazy-mounted live
 * previews. Preview opens the full-page demo; Use creates a draft
 * page in the chosen site and lands in the builder. The only
 * server fetch is the site list, narrowed to the two columns the
 * picker renders.
 */
export default async function TemplateGalleryPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: sitesData } = await supabase
    .from("sites")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: true })
    .limit(100);
  const sites = (sitesData ?? []) as SiteOption[];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>
            Template <em>Gallery</em>
          </h1>
          <p className={ui.subtitle}>
            {`Start from a proven layout in ${context.workspace.name}. Preview shows the real template full-page — using it creates a draft page you can edit in the builder.`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/websites" className={ui.btnGhost}>
            ← Websites
          </Link>
          <Link href="/control/pages" className={ui.btnGhost}>
            My pages
          </Link>
        </div>
      </header>

      {sites.length === 0 && (
        <div className={ui.notice}>
          You have no site yet — previews work, but a template needs a site to
          live on before you can use it.{" "}
          <Link href="/control/pages">Create a site on the Pages screen →</Link>
        </div>
      )}

      <GalleryClient sites={sites} />
      <p className={ui.cellMuted} style={{ marginTop: 14 }}>
        {PAGE_TEMPLATES.length} templates — every preview is the real template
        rendered live, not a screenshot.
      </p>
    </main>
  );
}
