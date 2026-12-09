"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import {
  Building2,
  CircleDot,
  Compass,
  Mail,
  Phone,
  Tag,
  User,
} from "lucide-react";
import Drawer from "../../ui/drawer";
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
  leadStatus: string | null;
  leadScore: number | null;
  /** Rule-based score computed on read from real signals. */
  computedScore: number;
  ownerName: string | null;
  createdAt: string;
  tags: { id: string; name: string; color: TagColor }[];
};

function formatCreatedDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <p className={styles.label} style={{ margin: "0 0 4px" }}>
        {label}
      </p>
      <div style={{ fontSize: 13, color: "var(--tc-text)" }}>{children}</div>
    </div>
  );
}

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
  const [active, setActive] = useState<ContactTableRow | null>(null);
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

  // Row click opens the quick-view drawer — unless the click landed on
  // an interactive element (the bulk-select checkbox, the name link),
  // which keeps its own behaviour.
  function handleRowClick(
    event: MouseEvent<HTMLTableRowElement>,
    row: ContactTableRow,
  ) {
    const target = event.target as HTMLElement;
    if (target.closest("a, button, input, select, textarea, label")) {
      return;
    }
    setActive(row);
  }

  return (
    <>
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

      <div className={styles.dbWrap}>
        <table className={styles.dbTable}>
          <colgroup>
            <col style={{ width: 36 }} />
            <col style={{ minWidth: 200 }} />
            <col style={{ minWidth: 150 }} />
            <col style={{ minWidth: 130 }} />
            <col style={{ minWidth: 150 }} />
            <col style={{ minWidth: 190 }} />
            <col style={{ minWidth: 130 }} />
            <col style={{ minWidth: 120 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={(event) => toggleAll(event.target.checked)}
                  aria-label="Select all contacts"
                />
              </th>
              <th>
                <span className={styles.dbTh}>
                  <User size={13} /> Name
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <Building2 size={13} /> Company
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <CircleDot size={13} /> Stage
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <Tag size={13} /> Tags
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <Mail size={13} /> Email
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <Phone size={13} /> Phone
                </span>
              </th>
              <th>
                <span className={styles.dbTh}>
                  <Compass size={13} /> Source
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                onClick={(event) => handleRowClick(event, row)}
                style={{
                  cursor: "pointer",
                  ...(row.archived ? { opacity: 0.55 } : undefined),
                }}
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
                    <span
                      className={
                        row.computedScore >= 70
                          ? `${styles.badge} ${styles.badgeGreen}`
                          : row.computedScore >= 40
                            ? `${styles.badge} ${styles.badgeAmber}`
                            : styles.badge
                      }
                      title="Computed lead score — from profile completeness, activity and deals"
                    >
                      Score {row.computedScore}
                    </span>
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
          <tfoot>
            <tr>
              <td colSpan={8} style={{ padding: 0, borderBottom: "none" }}>
                <a href="#add-contact" className={styles.ghostRow}>
                  New contact
                </a>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </form>

    <Drawer
      open={active !== null}
      onClose={() => setActive(null)}
      title={active?.name ?? ""}
      subtitle={
        active
          ? [active.jobTitle, active.companyName].filter(Boolean).join(" · ") ||
            null
          : null
      }
      footer={
        active ? (
          <>
            <Link
              href={`/control/crm/contacts/${active.id}`}
              className={`${styles.btnPrimary} ${styles.btnSmall}`}
            >
              Open full profile
            </Link>
            <Link
              href={`/control/crm/contacts/${active.id}#followup`}
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Add follow-up
            </Link>
            <Link
              href={`/control/pipeline?contact=${active.id}`}
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              New deal
            </Link>
          </>
        ) : undefined
      }
    >
      {active && (
        <div>
          <div
            className={styles.linkRow}
            style={{ flexWrap: "wrap", marginBottom: 18 }}
          >
            <span className={stageBadgeClass(active.stage)}>
              {active.stage}
            </span>
            {active.leadStatus && (
              <span className={styles.badge}>
                Lead · {active.leadStatus}
              </span>
            )}
            {active.archived && <span className={styles.badge}>Archived</span>}
          </div>

          <DetailRow label="Company">
            {active.companyName ?? "—"}
          </DetailRow>
          <DetailRow label="Email">
            {active.email ? (
              <a
                href={`mailto:${active.email}`}
                style={{ color: "var(--tc-purple-light)" }}
              >
                {active.email}
              </a>
            ) : (
              "—"
            )}
          </DetailRow>
          <DetailRow label="Phone">
            {active.phone ? (
              <a
                href={`tel:${active.phone}`}
                style={{ color: "var(--tc-purple-light)" }}
              >
                {active.phone}
              </a>
            ) : (
              "—"
            )}
          </DetailRow>
          <DetailRow label="Owner">{active.ownerName ?? "Unassigned"}</DetailRow>
          {active.leadScore !== null && (
            <DetailRow label="Lead score (manual)">{active.leadScore}</DetailRow>
          )}
          <DetailRow label="Computed score">
            {active.computedScore} / 100
          </DetailRow>
          <DetailRow label="Source">{active.source ?? "—"}</DetailRow>
          <DetailRow label="Tags">
            {active.tags.length === 0 ? (
              "—"
            ) : (
              <span className={styles.linkRow} style={{ flexWrap: "wrap" }}>
                {active.tags.map((tag) => (
                  <span key={tag.id} className={tagBadgeClass(tag.color)}>
                    {tag.name}
                  </span>
                ))}
              </span>
            )}
          </DetailRow>
          <DetailRow label="Added">
            {formatCreatedDate(active.createdAt)}
          </DetailRow>
        </div>
      )}
    </Drawer>
    </>
  );
}
