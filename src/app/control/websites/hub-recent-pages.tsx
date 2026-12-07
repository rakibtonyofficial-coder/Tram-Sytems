"use client";

import { useState } from "react";
import Link from "next/link";
import { togglePagePublished } from "../pages/inline-actions";
import ListToast from "../pages/list-toast";
import StatusPill, { pageStatus } from "../pages/status-pill";
import { formatRelative } from "../ui/relative-time";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

export type HubRecentPage = {
  id: string;
  title: string;
  slug: string;
  is_published: boolean;
  updated_at: string;
  siteName: string;
  sitePublished: boolean;
};

/**
 * Recent-pages table on the Websites hub: Edit in the builder,
 * View live, and an optimistic publish toggle — the pill flips the
 * moment it is clicked and rolls back with a toast if the save
 * fails, so the hub never makes the user wait on a round trip.
 */
export default function HubRecentPages({
  initialPages,
}: {
  initialPages: HubRecentPage[];
}) {
  const [pages, setPages] = useState(initialPages);
  const [note, setNote] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  async function toggle(page: HubRecentPage) {
    const next = !page.is_published;
    setPages((current) =>
      current.map((entry) =>
        entry.id === page.id ? { ...entry, is_published: next } : entry
      )
    );
    const result = await togglePagePublished(page.id, next);
    if (!result.ok) {
      setPages((current) =>
        current.map((entry) =>
          entry.id === page.id ? { ...entry, is_published: !next } : entry
        )
      );
      setNote({ text: result.error, error: true });
    }
  }

  if (pages.length === 0) {
    return (
      <div className={ui.empty}>
        <p className={ui.emptyTitle}>No pages yet</p>
        <p className={ui.emptyText}>
          Create a site, then start a page from a template — it will show up
          here with its live link.
        </p>
      </div>
    );
  }

  return (
    <div className={`${ui.tableWrap} ${w.elevate}`}>
      <table className={ui.table}>
        <thead>
          <tr>
            <th>Page</th>
            <th>Site</th>
            <th>Status</th>
            <th>Updated</th>
            <th style={{ textAlign: "right" }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page) => {
            const isLive = page.is_published && page.sitePublished;
            return (
              <tr key={page.id}>
                <td>
                  <Link href={`/control/pages/${page.id}`}>{page.title}</Link>
                  <div className={ui.cellMuted}>/{page.slug}</div>
                </td>
                <td>{page.siteName}</td>
                <td>
                  <StatusPill
                    status={pageStatus(page.is_published, page.sitePublished)}
                  />
                </td>
                <td className={ui.cellMuted}>
                  {formatRelative(page.updated_at)}
                </td>
                <td>
                  <div
                    className={ui.linkRow}
                    style={{ justifyContent: "flex-end" }}
                  >
                    <Link
                      href={`/control/pages/${page.id}`}
                      className={`${ui.btnPrimary} ${ui.btnSmall}`}
                    >
                      Edit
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
                    <button
                      type="button"
                      className={`${ui.btnGhost} ${ui.btnSmall}`}
                      onClick={() => toggle(page)}
                      aria-pressed={page.is_published}
                    >
                      {page.is_published ? "Unpublish" : "Publish"}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ListToast note={note} onDone={() => setNote(null)} />
    </div>
  );
}
