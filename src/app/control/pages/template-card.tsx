"use client";

import Link from "next/link";
import { SECTION_TYPES } from "@/types/control/pages";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import { createPageFromTemplate } from "./actions";
import LazyMount from "./lazy-mount";
import SectionPreview from "./section-preview";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";

export type SiteOption = { id: string; name: string };

/**
 * One template in the gallery: who it is for, its category and
 * blocks, a lazy-mounted live mini render of its real sections
 * (mounts only when scrolled into view, so the gallery paints
 * instantly), and the Preview / Use actions. Keyed by templateId —
 * the template definitions live in a plain module both server and
 * client import directly.
 */
export default function TemplateCard({
  templateId,
  sites,
}: {
  templateId: string;
  sites: SiteOption[];
}) {
  const template = PAGE_TEMPLATES.find((entry) => entry.id === templateId);
  if (!template) return null;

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
        <LazyMount height={190} label={`Loading ${template.name} preview`}>
          <SectionPreview sections={sections} variant="mini" />
        </LazyMount>
      </Link>
      <div>
        <p
          className={ui.cardTitle}
          style={{
            margin: 0,
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          {template.name}
          <span className={`${ui.badge} ${ui.badgeRed}`}>
            {template.category}
          </span>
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
            <SubmitButton
              label="Use this template"
              pendingLabel="Creating…"
              className={`${ui.btnPrimary} ${ui.btnSmall}`}
            />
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
