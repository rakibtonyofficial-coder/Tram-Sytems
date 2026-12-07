import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import { SECTION_TYPES } from "@/types/control/pages";
import type { SiteOption } from "../../template-card";
import SubmitButton from "../../../ui/submit-button";
import { createPageFromTemplate } from "../../actions";
import SectionPreview from "../../section-preview";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * Full-page TEMPLATE DEMO: renders the template's actual sections
 * with the real public renderer in preview mode. It is a pure
 * render of in-code template data — no site or page rows are
 * created, read or written, and the demo's forms cannot submit.
 */
export default async function TemplateDemoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const template = PAGE_TEMPLATES.find((entry) => entry.id === id);
  if (!template) notFound();

  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: sitesData } = await supabase
    .from("sites")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: true })
    .limit(100);
  const sites = (sitesData ?? []) as SiteOption[];

  const sections = template.build();
  const blockLabels = Array.from(
    new Set(
      sections.map(
        (section) =>
          SECTION_TYPES.find((entry) => entry.value === section.type)?.label ??
          section.type
      )
    )
  );

  return (
    <main className={ui.page}>
      {/* Demo bar */}
      <div
        className={ui.panel}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: 12,
          borderColor: "rgba(217, 45, 32, 0.45)",
        }}
      >
        <div style={{ flex: "1 1 260px" }}>
          <p className={ui.kicker} style={{ margin: 0 }}>
            Template demo — {template.name}
          </p>
          <p className={ui.panelHint} style={{ margin: "6px 0 0" }}>
            This is exactly what the template looks like, rendered live. The
            forms in a demo do not submit. For: {template.audience}
          </p>
          <div
            className={ui.linkRow}
            style={{ flexWrap: "wrap", gap: 6, marginTop: 8 }}
          >
            {blockLabels.map((label) => (
              <span key={label} className={ui.badge}>
                {label}
              </span>
            ))}
          </div>
        </div>
        <div
          className={ui.toolbar}
          style={{ alignItems: "flex-end", marginLeft: "auto" }}
        >
          <Link
            href="/control/pages/templates"
            className={`${ui.btnGhost} ${ui.btnSmall}`}
          >
            ← All templates
          </Link>
          {sites.length > 0 ? (
            <form
              action={createPageFromTemplate}
              className={ui.form}
              style={{ display: "flex", gap: 8, alignItems: "flex-end" }}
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
              <SubmitButton label="Use this template" pendingLabel="Creating…" />
            </form>
          ) : (
            <Link href="/control/pages" className={ui.btnPrimary}>
              Create a site to use it
            </Link>
          )}
        </div>
      </div>

      {/* The demo render itself */}
      <div style={{ marginTop: 16 }}>
        <SectionPreview sections={sections} siteName={template.name} />
      </div>

      <p className={ui.cellMuted} style={{ marginTop: 12 }}>
        Demo only — nothing was saved. “Use this template” creates a draft
        page with these sections in the site you choose, ready to edit in the
        builder.
      </p>
    </main>
  );
}
