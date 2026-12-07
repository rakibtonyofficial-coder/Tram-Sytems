"use client";

import { useState } from "react";
import Link from "next/link";
import { deletePageInline, togglePagePublished } from "./inline-actions";
import ListToast from "./list-toast";
import { formatRelative } from "../ui/relative-time";
import ui from "../ui/ui.module.css";

export type PageListRow = {
  id: string;
  site_id: string;
  title: string;
  slug: string;
  is_published: boolean;
  updated_at: string;
};

export type SiteLiteMap = Record<
  string,
  { name: string; is_published: boolean }
>;

/**
 * Pages table with GHL-style row quick actions: Edit in the
 * builder, View live, an optimistic publish toggle and an
 * optimistic two-step delete — the row reacts the moment it is
 * clicked and rolls back with a toast if the server refuses.
 */
export default function PagesClient({
  initialPages,
  sitesById,
  viewCounts,
}: {
  initialPages: PageListRow[];
  sitesById: SiteLiteMap;
  viewCounts: Record<string, number>;
}) {
  const [pages, setPages] = useState(initialPages);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [note, setNote] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  async function toggle(page: PageListRow) {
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

  async function remove(page: PageListRow, index: number) {
    setConfirmId(null);
    setPages((current) => current.filter((entry) => entry.id !== page.id));
    const result = await deletePageInline(page.id);
    if (!result.ok) {
      setPages((current) => {
        const next = [...current];
        next.splice(Math.min(index, next.length), 0, page);
        return next;
      });
      setNote({ text: result.error, error: true });
    } else {
      setNote({ text: `Deleted “${page.title}”.` });
    }
  }

  if (pages.length === 0) {
    return (
      <div className={ui.empty}>
        <p className={ui.emptyTitle}>No pages yet</p>
        <p className={ui.emptyText}>
          Create the first one below from a template.
        </p>
      </div>
    );
  }

  return (
    <div className={ui.tableWrap}>
      <table className={ui.table}>
        <thead>
          <tr>
            <th>Title</th>
            <th>Site</th>
            <th>Status</th>
            <th>Views</th>
            <th>Updated</th>
            <th style={{ textAlign: "right" }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {pages.map((page, index) => {
            const site = sitesById[page.site_id];
            const isLive = page.is_published && (site?.is_published ?? false);
            return (
              <tr key={page.id}>
                <td>
                  <Link href={`/control/pages/${page.id}`}>{page.title}</Link>
                  <div className={ui.cellMuted}>/{page.slug}</div>
                </td>
                <td>{site?.name ?? "—"}</td>
                <td>
                  {isLive ? (
                    <span className={`${ui.badge} ${ui.badgeGreen}`}>Live</span>
                  ) : page.is_published ? (
                    <span className={`${ui.badge} ${ui.badgeAmber}`}>
                      Site is draft
                    </span>
                  ) : (
                    <span className={ui.badge}>Draft</span>
                  )}
                </td>
                <td>{viewCounts[page.id] ?? 0}</td>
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
                      className={`${ui.btnGhost} ${ui.btnSmall}`}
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
                    {confirmId === page.id ? (
                      <>
                        <button
                          type="button"
                          className={`${ui.btnDanger} ${ui.btnSmall}`}
                          onClick={() => remove(page, index)}
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                          onClick={() => setConfirmId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={`${ui.btnGhost} ${ui.btnSmall}`}
                        onClick={() => setConfirmId(page.id)}
                      >
                        Delete
                      </button>
                    )}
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
