"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Loader2, Lock } from "lucide-react";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import { slugifySlug } from "@/types/control/pages";
import { createPageFromTemplateInline } from "./inline-actions";
import LazyMount from "./lazy-mount";
import SectionPreview from "./section-preview";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

export type SiteOption = { id: string; name: string };

/**
 * One template in the gallery, GHL-picker style: a white card whose
 * preview sits in a browser-chrome frame (traffic-light dots + URL
 * pill) so it reads as a website screenshot; hovering reveals
 * Preview / Use template over the preview, and the footer always
 * carries the name, category, section count and a persistent Use
 * button (the owner is on a phone — nothing depends on hover).
 *
 * "Use template" is the fast inline flow: one server call creates
 * the draft page, then the router moves straight to the builder —
 * no form post and no redirect chain. The preview lazy-mounts when
 * scrolled into view, so the gallery paints instantly.
 */
export default function TemplateCard({
  templateId,
  sites,
}: {
  templateId: string;
  sites: SiteOption[];
}) {
  const router = useRouter();
  const [siteId, setSiteId] = useState(sites[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const template = PAGE_TEMPLATES.find((entry) => entry.id === templateId);
  if (!template) return null;

  const sections = template.build();
  const demoHref = `/control/pages/templates/${template.id}`;
  const canUse = sites.length > 0;
  const templateIdValue = template.id;

  function create() {
    if (pending || !siteId) return;
    setError(null);
    startTransition(async () => {
      const result = await createPageFromTemplateInline(
        siteId,
        templateIdValue
      );
      if (result.ok) {
        router.push(`/control/pages/${result.pageId}`);
      } else {
        setError(result.error);
      }
    });
  }

  const renderUseButton = (className: string) => (
    <button
      type="button"
      className={className}
      onClick={create}
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? (
        <>
          <Loader2 size={15} className={w.spin} aria-hidden />
          Creating…
        </>
      ) : (
        "Use template"
      )}
    </button>
  );

  return (
    <div className={`${w.card} ${w.cardHover} ${w.tplCard}`}>
      {/* Browser-chrome frame + live preview */}
      <div>
        <div className={w.browserBar} aria-hidden>
          <span className={w.browserDots}>
            <span className={w.dotR} />
            <span className={w.dotY} />
            <span className={w.dotG} />
          </span>
          <span className={w.urlPill}>
            <Lock size={11} aria-hidden />
            /p/{slugifySlug(template.name)}
          </span>
        </div>
        <div style={{ position: "relative" }}>
          <div
            className={w.previewViewport}
            role="link"
            tabIndex={0}
            aria-label={`Preview the ${template.name} template`}
            onClick={() => router.push(demoHref)}
            onKeyDown={(event) => {
              if (event.key === "Enter") router.push(demoHref);
            }}
          >
            <LazyMount height={190} label={`Loading ${template.name} preview`}>
              <SectionPreview sections={sections} variant="mini" />
            </LazyMount>
          </div>
          <div className={w.overlay}>
            <Link href={demoHref} className={w.overlayBtnLight}>
              <Eye size={15} aria-hidden />
              Preview
            </Link>
            {canUse && renderUseButton(ui.btnPrimary)}
          </div>
        </div>
      </div>

      {/* Footer: name + meta + persistent actions */}
      <div className={w.tplBody}>
        <div>
          <p className={w.tplName}>{template.name}</p>
          <div className={w.tplMeta} style={{ marginTop: 6 }}>
            <span className={`${ui.badge} ${ui.badgeRed}`}>
              {template.category}
            </span>
            <span className={ui.cellMuted}>
              {sections.length} section{sections.length === 1 ? "" : "s"} ·
              For: {template.audience}
            </span>
          </div>
        </div>
        <p className={w.tplDesc}>{template.description}</p>

        <div className={w.tplActions}>
          {canUse ? (
            <>
              {sites.length > 1 && (
                <label className={ui.field} style={{ flex: 1 }}>
                  <span className={ui.label}>Site</span>
                  <select
                    className={ui.select}
                    value={siteId}
                    onChange={(event) => setSiteId(event.target.value)}
                    disabled={pending}
                  >
                    {sites.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Link
                href={demoHref}
                className={`${ui.btnGhost} ${ui.btnSmall}`}
                style={sites.length > 1 ? undefined : { marginRight: "auto" }}
              >
                Preview
              </Link>
              {renderUseButton(`${ui.btnPrimary} ${ui.btnSmall}`)}
            </>
          ) : (
            <span className={ui.cellMuted}>
              Create a site first to use this template.
            </span>
          )}
        </div>
        {error && <p className={w.actionError}>{error}</p>}
      </div>
    </div>
  );
}
