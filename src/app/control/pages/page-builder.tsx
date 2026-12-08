"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import type { PageSection } from "@/types/control/pages";
import BuilderShell from "./builder-shell";
import SoonBadge from "../ui/soon-badge";
import ui from "../ui/ui.module.css";
import styles from "./builder.module.css";

export type SitePageOption = {
  id: string;
  title: string;
  slug: string;
  is_published: boolean;
};

/** Save button with an instant pending state (the save itself is a
 *  form post that lands back here with ?saved=1). */
function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={ui.btnPrimary} disabled={pending}>
      {pending ? "Saving…" : "Save page"}
    </button>
  );
}

/**
 * Builder-style page editor: page identity / publish top bar on
 * top of the shared drag & drop BuilderShell (Elements palette /
 * live canvas / block settings / Outline). It renders INSIDE the
 * page settings form — the hidden sections_json input is what
 * updatePage reads. Form options stay out of the first load: the
 * shell fetches them on demand when a form block is selected.
 */
export default function PageBuilder({
  initialSections,
  pageId,
  pageTitle,
  pageSlug,
  pagePublished,
  siteName,
  sitePublished,
  siteAccent,
  sitePages,
}: {
  initialSections: PageSection[];
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  pagePublished: boolean;
  siteName: string;
  sitePublished: boolean;
  siteAccent?: string;
  sitePages: SitePageOption[];
}) {
  const router = useRouter();
  const [sections, setSections] = useState<PageSection[]>(initialSections);
  const [published, setPublished] = useState<boolean>(pagePublished);

  const isLive = published && sitePublished;

  return (
    <div>
      <input type="hidden" name="sections_json" value={JSON.stringify(sections)} />

      {/* ── Top bar: identity, status, publish, save ─────────────── */}
      <div className={styles.topbar}>
        {sitePages.length >= 1 && (
          <label className={styles.topbarField}>
            <span className={styles.topbarLabel}>Page on this site</span>
            <select
              className={ui.select}
              value={pageId}
              onChange={(event) => {
                if (event.target.value !== pageId) {
                  router.push(`/control/pages/${event.target.value}`);
                }
              }}
              aria-label="Switch to another page on this site"
            >
              {sitePages.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                  {entry.is_published ? "" : " (draft)"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.topbarField}>
          <span className={styles.topbarLabel}>Page title *</span>
          <input
            className={ui.input}
            name="title"
            defaultValue={pageTitle}
            required
          />
        </label>
        <label className={`${styles.topbarField} ${styles.topbarFieldSlug}`}>
          <span className={styles.topbarLabel}>Slug *</span>
          <input
            className={ui.input}
            name="slug"
            defaultValue={pageSlug}
            required
          />
        </label>
        <div className={styles.topbarActions}>
          {isLive ? (
            <span className={`${ui.badge} ${ui.badgeGreen}`}>Live</span>
          ) : published ? (
            <span className={`${ui.badge} ${ui.badgeAmber}`}>
              Published (site is draft)
            </span>
          ) : (
            <span className={ui.badge}>Draft</span>
          )}
          {isLive && (
            <a
              className={ui.mono}
              href={`/p/${pageSlug}`}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 12.5 }}
            >
              /p/{pageSlug} ↗
            </a>
          )}
          <label className={ui.checkbox}>
            <input
              type="checkbox"
              name="is_published"
              checked={published}
              onChange={(event) => setPublished(event.target.checked)}
            />
            Published
          </label>
          <SaveButton />
        </div>
      </div>

      <div className={styles.noteStrip}>
        <span className={styles.noteItem}>
          Drag blocks on the canvas to reorder — drag elements from the
          Elements panel to add them, or use the Outline list.
        </span>
        <span className={styles.noteItem}>
          A/B testing <SoonBadge />
        </span>
        <span className={styles.noteItem}>
          Custom domain <SoonBadge />
        </span>
        <span className={styles.noteItem}>
          SEO &amp; page settings <SoonBadge />
        </span>
      </div>

      <BuilderShell
        sections={sections}
        setSections={setSections}
        siteName={siteName}
        accent={siteAccent}
      />
    </div>
  );
}
