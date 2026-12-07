"use client";

import { useState } from "react";
import { updateMilestoneInline } from "./inline-actions";
import styles from "../ui/ui.module.css";

/**
 * Inline milestone editors shared by the project page panel and the
 * cross-project milestones page: click the name to rename, click the
 * due date to change it. Both save through updateMilestoneInline
 * optimistically and revert with an inline error on failure.
 */
export function MilestoneNameEditor({
  milestoneId,
  initialName,
  completed,
}: {
  milestoneId: string;
  initialName: string;
  completed?: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function commit() {
    setEditing(false);
    const trimmed = name.trim();
    if (!trimmed || trimmed === initialName) {
      setName(initialName);
      return;
    }
    setName(trimmed);
    const result = await updateMilestoneInline(milestoneId, { name: trimmed });
    if (!result.ok) {
      setName(initialName);
      setError(result.error);
    } else {
      setError(null);
    }
  }

  if (editing) {
    return (
      <input
        className={styles.input}
        value={name}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          }
          if (event.key === "Escape") {
            setName(initialName);
            setEditing(false);
          }
        }}
        aria-label="Milestone name"
        style={{ minHeight: 30, fontSize: 13, maxWidth: 320 }}
      />
    );
  }

  return (
    <>
      <span
        className={styles.cellStrong}
        style={completed ? { textDecoration: "line-through" } : undefined}
        onClick={() => setEditing(true)}
        title="Click to rename"
      >
        {name}
      </span>
      {error && (
        <span style={{ color: "#B42318", fontSize: 11, marginLeft: 8 }} role="alert">
          {error}
        </span>
      )}
    </>
  );
}

export function MilestoneDueEditor({
  milestoneId,
  initialDueDate,
  overdue,
  formatDate,
}: {
  milestoneId: string;
  initialDueDate: string | null;
  overdue?: boolean;
  /** Optional display formatter (the cross-project page formats dates). */
  formatDate?: (date: string) => string;
}) {
  const [dueDate, setDueDate] = useState(initialDueDate ?? "");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function commit(next: string) {
    setEditing(false);
    if ((next || null) === initialDueDate) return;
    const result = await updateMilestoneInline(milestoneId, {
      due_date: next || null,
    });
    if (!result.ok) {
      setDueDate(initialDueDate ?? "");
      setError(result.error);
    } else {
      setError(null);
    }
  }

  if (editing) {
    return (
      <input
        className={styles.input}
        type="date"
        value={dueDate}
        autoFocus
        onChange={(event) => setDueDate(event.target.value)}
        onBlur={() => void commit(dueDate)}
        aria-label="Milestone due date"
        style={{ minHeight: 30, fontSize: 12, width: "auto" }}
      />
    );
  }

  const label = dueDate
    ? formatDate
      ? formatDate(dueDate)
      : `due ${dueDate}`
    : "no due date";

  return (
    <>
      <span
        onClick={() => setEditing(true)}
        title="Click to change the due date"
        style={
          overdue
            ? { color: "#B42318", fontWeight: 600, cursor: "pointer" }
            : { cursor: "pointer" }
        }
      >
        {label}
        {overdue ? " · overdue" : ""}
      </span>
      {error && (
        <span style={{ color: "#B42318", fontSize: 11, marginLeft: 8 }} role="alert">
          {error}
        </span>
      )}
    </>
  );
}
