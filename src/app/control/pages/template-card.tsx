import Link from "next/link";
import { SECTION_TYPES, type Site } from "@/types/control/pages";
import type { PageTemplate } from "@/lib/control/page-templates";
import { createPageFromTemplate } from "./actions";
import SectionPreview from "./section-preview";
import ui from "../ui/ui.module.css";

/**
 * One template in the gallery: a live mini render of the template's
 * real sections (non-interactive), who it is for, its blocks, and
 * the Preview / Use actions. Used by the gallery page and the pages
 * index so both stay identical.
 */
export default function TemplateCard({
  template,
  sites,
}: {
  template: PageTemplate;
  sites: Site[];
}) {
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
    <div
      className={ui.card}
      style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14 }}
    >
      <Link
        href={`/control/pages/templates/${template.id}`}
        aria-label={`Preview the ${template.name} template`}
        style={{ display: "block" }}
      >
        <SectionPreview sections={sections} variant="mini" />
      </Link>
      <div>
        <p className={ui.cardTitle} style={{ margin: 0 }}>
          {template.name}
        </p>
        <p className={ui.cardMeta} style={{ margin: "3px 0 0" }}>
          For: {template.audience}
        </p>
        <p className={ui.cardMeta} style={{ margin: "6px 0 0" }}>
          {template.description}
        </p>
      </div>
      <div className={ui.linkRow} style={{ flexWrap: "wrap", gap: 6 }}>
        {blockLabels.map((label) => (
          <span key={label} className={ui.badge}>
            {label}
          </span>
        ))}
      </div>
      <div
        className={ui.toolbar}
        style={{ marginTop: "auto", alignItems: "flex-end" }}
      >
        <Link
          href={`/control/pages/templates/${template.id}`}
          className={`${ui.btnGhost} ${ui.btnSmall}`}
        >
          Preview
        </Link>
        {sites.length > 0 ? (
          <form
            action={createPageFromTemplate}
            className={ui.form}
            style={{ display: "flex", gap: 8, alignItems: "flex-end", flex: 1 }}
          >
            <input type="hidden" name="template" value={template.id} />
            <label className={ui.field} style={{ flex: 1 }}>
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
            <button type="submit" className={`${ui.btnPrimary} ${ui.btnSmall}`}>
              Use this template
            </button>
          </form>
        ) : (
          <span className={ui.cellMuted}>
            Create a site first to use this template.
          </span>
        )}
      </div>
    </div>
  );
}
