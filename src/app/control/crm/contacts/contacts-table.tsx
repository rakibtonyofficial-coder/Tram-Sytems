"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "../../ui/ui.module.css";
import { bulkAddTag, bulkArchive } from "./actions";
import type { TagColor } from "./types";

export type ContactTableRow = {
  id: string;
  name: string;
  jobTitle: string | null;
  companyName: string | null;
  stage: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  archived: boolean;
  tags: { id: string; name: string; color: TagColor }[];
};

export type TagOption = { id: string; name: string; color: TagColor };

function stageBadgeClass(stage: string): string {
  switch (stage) {
    case "customer":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "prospect":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "lead":
    case "partner":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

export function tagBadgeClass(color: TagColor): string {
  switch (color) {
    case "green":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "amber":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "red":
      return `${styles.badge} ${styles.badgeRed}`;
    case "purple":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

export default function ContactsTable({
  rows,
  bulkTags,
}: {
  rows: ContactTableRow[];
  bulkTags: TagOption[];
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

  const allSelected = rows.length > 0 && selected.size === rows.length;
  const someSelected = selected.size > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  function toggleOne(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(rows.map((row) => row.id)) : new Set());
  }

  return (
    <form>
      {selected.size > 0 && (
        <div className={styles.toolbar} style={{ marginBottom: 14 }}>
          <span className={styles.cellStrong}>
            {selected.size} selected
          </span>
          <select
            className={styles.select}
            name="tag_id"
            defaultValue={bulkTags[0]?.id ?? ""}
            aria-label="Tag to add"
          >
            {bulkTags.length === 0 && <option value="">No tags yet</option>}
            {bulkTags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            formAction={bulkAddTag}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            disabled={bulkTags.length === 0}
          >
            Add tag
          </button>
          <button
            type="submit"
            formAction={bulkArchive}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Archive
          </button>
          <button
            type="button"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            onClick={() => setSelected(new Set())}
          >
            Clear
          </button>
        </div>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: 36 }}>
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={(event) => toggleAll(event.target.checked)}
                  aria-label="Select all contacts"
                />
              </th>
              <th>Name</th>
              <th>Company</th>
              <th>Stage</th>
              <th>Tags</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                style={row.archived ? { opacity: 0.55 } : undefined}
              >
                <td>
                  <input
                    type="checkbox"
                    name="contact_ids"
                    value={row.id}
                    checked={selected.has(row.id)}
                    onChange={(event) =>
                      toggleOne(row.id, event.target.checked)
                    }
                    aria-label={`Select ${row.name}`}
                  />
                </td>
                <td>
                  <Link href={`/control/crm/contacts/${row.id}`}>
                    {row.name}
                  </Link>
                  {row.jobTitle && (
                    <div className={styles.cellMuted}>{row.jobTitle}</div>
                  )}
                </td>
                <td>{row.companyName ?? "—"}</td>
                <td>
                  <span className={styles.linkRow}>
                    <span className={stageBadgeClass(row.stage)}>
                      {row.stage}
                    </span>
                    {row.archived && (
                      <span className={styles.badge}>Archived</span>
                    )}
                  </span>
                </td>
                <td>
                  {row.tags.length === 0 ? (
                    <span className={styles.cellMuted}>—</span>
                  ) : (
                    <span className={styles.linkRow} style={{ flexWrap: "wrap" }}>
                      {row.tags.map((tag) => (
                        <span key={tag.id} className={tagBadgeClass(tag.color)}>
                          {tag.name}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
                <td className={styles.cellMuted}>{row.email ?? "—"}</td>
                <td className={styles.cellMuted}>{row.phone ?? "—"}</td>
                <td className={styles.cellMuted}>{row.source ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </form>
  );
}
