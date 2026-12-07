"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { SiteTheme } from "@/types/control/pages";
import { deleteSite, updateSite } from "./actions";
import { toggleSitePublished } from "./inline-actions";
import ListToast from "./list-toast";
import { formatRelative } from "../ui/relative-time";
import SoonBadge from "../ui/soon-badge";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";

export type SiteListRow = {
  id: string;
  name: string;
  slug: string;
  theme: SiteTheme;
  is_published: boolean;
  updated_at: string;
};

export type PageLite = {
  id: string;
  title: string;
  slug: string;
  is_published: boolean;
  updated_at: string;
  views: number;
};

/**
 * GHL-style websites list: one row per site with page count, total
 * views and updated time; the publish pill is an optimistic toggle
 * (flips instantly, rolls back with a toast on failure); expanding
 * a row shows its pages inline plus the site settings form.
 */
export default function SitesClient({
  sites,
  pagesBySite,
  siteViews,
}: {
  sites: SiteListRow[];
  pagesBySite: Record<string, PageLite[]>;
  siteViews: Record<string, number>;
}) {
  const [expanded, setExpanded] = useState<string | null>(
    sites.length === 1 ? sites[0].id : null
  );
  const [note, setNote] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  return (
    <div>
      {sites.map((site) => (
        <SiteRow
          key={site.id}
          site={site}
          pages={pagesBySite[site.id] ?? []}
          totalViews={siteViews[site.id] ?? 0}
          expanded={expanded === site.id}
          onToggleExpand={() =>
            setExpanded((current) => (current === site.id ? null : site.id))
          }
          onError={(text) =>
            setNote({ text, error: true })
          }
        />
      ))}
      <ListToast note={note} onDone={() => setNote(null)} />
    </div>
  );
}

function SiteRow({
  site,
  pages,
  totalViews,
  expanded,
  onToggleExpand,
  onError,
}: {
  site: SiteListRow;
  pages: PageLite[];
  totalViews: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onError: (text: string) => void;
}) {
  const [published, setPublished] = useState(site.is_published);

  const firstPage = pages[0];
  const firstLivePage = pages.find((page) => page.is_published);

  async function togglePublish() {
    const next = !published;
    setPublished(next);
    const result = await toggleSitePublished(site.id, next);
    if (!result.ok) {
      setPublished(!next);
      onError(result.error);
    }
  }

  return (
    <div>
      <div className={ui.listRow}>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "none",
            border: "none",
            padding: 0,
            cursor: "pointer",
            textAlign: "left",
            flex: 1,
            minWidth: 0,
          }}
        >
          {expanded ? (
            <ChevronDown size={16} aria-hidden style={{ flexShrink: 0 }} />
          ) : (
            <ChevronRight size={16} aria-hidden style={{ flexShrink: 0 }} />
          )}
          <span
            aria-hidden
            style={{
              width: 12,
              height: 12,
              borderRadius: 999,
              flexShrink: 0,
              background: site.theme?.primary_color || "var(--tc-red)",
              boxShadow: "0 0 0 3px rgba(87, 70, 44, 0.10)",
            }}
          />
          <span style={{ minWidth: 0 }}>
            <span className={ui.cardTitle} style={{ display: "block" }}>
              {site.name}
            </span>
            <span className={ui.cardMeta} style={{ display: "block" }}>
              /{site.slug} · {pages.length} page{pages.length === 1 ? "" : "s"}{" "}
              · {totalViews} view{totalViews === 1 ? "" : "s"} · updated{" "}
              {formatRelative(site.updated_at)}
            </span>
          </span>
        </button>

        <div className={ui.linkRow}>
          <button
            type="button"
            onClick={togglePublish}
            aria-pressed={published}
            title={published ? "Unpublish this site" : "Publish this site"}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
          >
            {published ? (
              <span className={`${ui.badge} ${ui.badgeGreen}`}>Published</span>
            ) : (
              <span className={ui.badge}>Draft</span>
            )}
          </button>
          {firstPage ? (
            <Link
              href={`/control/pages/${firstPage.id}`}
              className={`${ui.btnGhost} ${ui.btnSmall}`}
            >
              Builder
            </Link>
          ) : (
            <span className={ui.cellMuted}>No pages yet</span>
          )}
          {published && firstLivePage && (
            <a
              href={`/p/${firstLivePage.slug}`}
              target="_blank"
              rel="noreferrer"
              className={`${ui.btnGhost} ${ui.btnSmall}`}
            >
              View live
            </a>
          )}
        </div>
      </div>

      {expanded && (
        <div style={{ padding: "6px 4px 20px" }}>
          {pages.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              {pages.map((page) => {
                const isLive = page.is_published && published;
                return (
                  <div key={page.id} className={ui.listRow}>
                    <div>
                      <Link href={`/control/pages/${page.id}`}>
                        {page.title}
                      </Link>
                      <span className={ui.cellMuted}>
                        {" "}
                        · /{page.slug} · {page.views} view
                        {page.views === 1 ? "" : "s"} · updated{" "}
                        {formatRelative(page.updated_at)}
                      </span>
                    </div>
                    <div className={ui.linkRow}>
                      {isLive ? (
                        <span className={`${ui.badge} ${ui.badgeGreen}`}>
                          Live
                        </span>
                      ) : page.is_published ? (
                        <span className={`${ui.badge} ${ui.badgeAmber}`}>
                          Site is draft
                        </span>
                      ) : (
                        <span className={ui.badge}>Draft</span>
                      )}
                      <Link
                        href={`/control/pages/${page.id}`}
                        className={`${ui.btnGhost} ${ui.btnSmall}`}
                      >
                        Edit in builder
                      </Link>
                      {isLive && (
                        <a
                          href={`/p/${page.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                        >
                          View live
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form action={updateSite} className={ui.form}>
            <input type="hidden" name="id" value={site.id} />
            {/* Publish state is owned by the toggle above; the hidden
                field keeps this form's save consistent with it. */}
            {published && (
              <input type="hidden" name="is_published" value="on" />
            )}
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Site name *</span>
                <input
                  className={ui.input}
                  name="name"
                  defaultValue={site.name}
                  required
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Slug *</span>
                <input
                  className={ui.input}
                  name="slug"
                  defaultValue={site.slug}
                  required
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Primary colour</span>
                <input
                  className={ui.input}
                  name="primary_color"
                  defaultValue={site.theme?.primary_color ?? ""}
                  placeholder="#C93435"
                />
              </label>
            </div>
            <div className={ui.toolbar}>
              <SubmitButton
                label="Save site"
                pendingLabel="Saving…"
                className={`${ui.btnPrimary} ${ui.btnSmall}`}
              />
              <span className={ui.grow} />
              <span
                className={ui.cellMuted}
                style={{ display: "flex", alignItems: "center", gap: 8 }}
              >
                Custom domain <SoonBadge /> — pages are served from
                /p/&lt;slug&gt; for now.
              </span>
            </div>
          </form>

          <form action={deleteSite} style={{ marginTop: 10 }}>
            <input type="hidden" name="id" value={site.id} />
            <SubmitButton
              label="Delete site"
              pendingLabel="Deleting…"
              className={`${ui.btnDanger} ${ui.btnSmall}`}
            />
          </form>
        </div>
      )}
    </div>
  );
}
