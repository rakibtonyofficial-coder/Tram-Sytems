"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { entryMinutes, formatMinutes } from "@/lib/control/people";
import {
  deleteTimeEntryInline,
  updateTimeEntryInline,
  type TimeEntryPatch,
} from "./inline-actions";
import styles from "../../ui/ui.module.css";

export type GridEntry = {
  id: string;
  userId: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  projectName: string;
  /** null while the timer is still running. */
  minutes: number | null;
  startedAt: string | null;
  note: string | null;
  loggedOn: string;
  billable: boolean;
};

export type GridMember = {
  id: string;
  name: string;
};

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function formatDayHeading(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

type EditDraft = {
  minutes: string;
  loggedOn: string;
  note: string;
  billable: boolean;
};

export default function TimesheetGrid({
  initialEntries,
  members,
  weekDays,
  weekStart,
  weekEnd,
  currentUserId,
  canManageAny,
}: {
  initialEntries: GridEntry[];
  members: GridMember[];
  /** Seven ISO dates, Monday first. */
  weekDays: string[];
  weekStart: string;
  weekEnd: string;
  currentUserId: string;
  canManageAny: boolean;
}) {
  const [entries, setEntries] = useState<GridEntry[]>(initialEntries);
  const [expanded, setExpanded] = useState<{
    userId: string;
    date: string;
  } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Re-sync when the server sends a new week (week navigation,
  // timer start/stop refresh, manual entry redirect). Render-phase
  // adjustment is the React-endorsed way to reset state on a prop
  // change (same pattern as ui/task-list.tsx).
  const [seenInitial, setSeenInitial] = useState(initialEntries);
  if (seenInitial !== initialEntries) {
    setSeenInitial(initialEntries);
    setEntries(initialEntries);
    setExpanded(null);
    setEditingId(null);
    setDraft(null);
    setError(null);
  }

  const hasRunning = entries.some((entry) => entry.minutes === null);
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [hasRunning]);

  const daySet = useMemo(() => new Set(weekDays), [weekDays]);

  // memberId -> date -> minutes (running timers count elapsed-to-now).
  const sums = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const entry of entries) {
      if (!daySet.has(entry.loggedOn)) continue;
      const byDay = map.get(entry.userId) ?? new Map<string, number>();
      byDay.set(
        entry.loggedOn,
        (byDay.get(entry.loggedOn) ?? 0) + entryMinutes(entry, nowMs),
      );
      map.set(entry.userId, byDay);
    }
    return map;
  }, [entries, daySet, nowMs]);

  const memberTotal = (userId: string): number => {
    const byDay = sums.get(userId);
    if (!byDay) return 0;
    let total = 0;
    for (const value of byDay.values()) total += value;
    return total;
  };
  const dayTotal = (date: string): number =>
    members.reduce((sum, member) => sum + (sums.get(member.id)?.get(date) ?? 0), 0);
  const teamTotal = members.reduce((sum, member) => sum + memberTotal(member.id), 0);

  const canManage = (entry: GridEntry): boolean =>
    entry.userId === currentUserId || canManageAny;

  const expandedEntries = expanded
    ? entries
        .filter(
          (entry) =>
            entry.userId === expanded.userId &&
            entry.loggedOn === expanded.date,
        )
        .sort((a, b) =>
          (a.startedAt ?? "").localeCompare(b.startedAt ?? ""),
        )
    : [];

  function toggleCell(userId: string, date: string) {
    setError(null);
    setEditingId(null);
    setDraft(null);
    setExpanded((current) =>
      current && current.userId === userId && current.date === date
        ? null
        : { userId, date },
    );
  }

  function startEdit(entry: GridEntry) {
    setError(null);
    setEditingId(entry.id);
    setDraft({
      minutes: entry.minutes != null ? String(entry.minutes) : "",
      loggedOn: entry.loggedOn,
      note: entry.note ?? "",
      billable: entry.billable,
    });
  }

  async function saveEdit(entry: GridEntry) {
    if (!draft) return;
    const running = entry.minutes === null;
    const patch: TimeEntryPatch = {
      note: draft.note.trim() ? draft.note.trim() : null,
      billable: draft.billable,
    };
    if (!running) {
      const minutes = Number.parseInt(draft.minutes, 10);
      if (!Number.isFinite(minutes) || minutes < 1) {
        setError("Enter a duration of at least 1 minute.");
        return;
      }
      patch.minutes = minutes;
      patch.logged_on = draft.loggedOn;
    }

    // Optimistic: apply locally, revert on failure.
    const previous = entries;
    const optimistic: GridEntry = {
      ...entry,
      minutes: running ? entry.minutes : (patch.minutes as number),
      loggedOn: running ? entry.loggedOn : (patch.logged_on as string),
      note: patch.note ?? null,
      billable: patch.billable as boolean,
    };
    setEntries((current) =>
      current.map((item) => (item.id === entry.id ? optimistic : item)),
    );
    // If the date moved the entry to another day, follow it there.
    if (!running && optimistic.loggedOn !== entry.loggedOn) {
      setExpanded({ userId: entry.userId, date: optimistic.loggedOn });
    }
    setBusyId(entry.id);
    const result = await updateTimeEntryInline(entry.id, patch);
    setBusyId(null);
    if (!result.ok) {
      setEntries(previous);
      setError(result.error);
      return;
    }
    setEditingId(null);
    setDraft(null);
  }

  async function removeEntry(entry: GridEntry) {
    if (
      !window.confirm(
        `Delete this entry (${entry.taskTitle})? This cannot be undone.`,
      )
    ) {
      return;
    }
    const previous = entries;
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    if (editingId === entry.id) {
      setEditingId(null);
      setDraft(null);
    }
    setBusyId(entry.id);
    const result = await deleteTimeEntryInline(entry.id);
    setBusyId(null);
    if (!result.ok) {
      setEntries(previous);
      setError(result.error);
    }
  }

  if (members.length === 0) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>
          Timesheet · {formatDayHeading(weekStart)} – {formatDayHeading(weekEnd)}
        </h2>
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No time logged this week</p>
          <p className={styles.emptyText}>
            Start a timer above or log time manually — entries land here.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>
        Timesheet · {formatDayHeading(weekStart)} – {formatDayHeading(weekEnd)}
      </h2>
      <p className={styles.panelHint}>
        Click a cell to see, edit or delete that day&apos;s entries. Running
        timers count up live.
      </p>
      {error && (
        <div className={styles.error} style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Member</th>
              {weekDays.map((date, index) => (
                <th key={date}>
                  {DAY_LABELS[index]} {formatDayHeading(date).split(" ")[0]}
                </th>
              ))}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const isExpandedRow =
                expanded !== null && expanded.userId === member.id;
              return [
                <tr key={member.id}>
                  <td className={styles.cellStrong}>{member.name}</td>
                  {weekDays.map((date) => {
                    const value = sums.get(member.id)?.get(date) ?? 0;
                    const isActive =
                      expanded?.userId === member.id && expanded?.date === date;
                    return (
                      <td key={date}>
                        <button
                          type="button"
                          onClick={() => toggleCell(member.id, date)}
                          aria-expanded={isActive}
                          className={isActive ? styles.btnPrimary : styles.btnGhost}
                          style={{
                            padding: "6px 10px",
                            fontSize: 12,
                            borderRadius: 10,
                            minWidth: 58,
                            justifyContent: "center",
                          }}
                        >
                          {value > 0 ? formatMinutes(value) : "—"}
                        </button>
                      </td>
                    );
                  })}
                  <td className={styles.cellStrong}>
                    {formatMinutes(memberTotal(member.id))}
                  </td>
                </tr>,
                isExpandedRow ? (
                  <tr key={`${member.id}-detail`}>
                    <td colSpan={9}>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          padding: "6px 0",
                        }}
                      >
                        <p className={styles.cardMeta}>
                          {member.name} ·{" "}
                          {expanded ? formatDayHeading(expanded.date) : ""} ·{" "}
                          {expandedEntries.length} entr
                          {expandedEntries.length === 1 ? "y" : "ies"}
                        </p>
                        {expandedEntries.length === 0 && (
                          <p className={styles.cardMeta}>
                            No entries this day.
                          </p>
                        )}
                        {expandedEntries.map((entry) => {
                          const running = entry.minutes === null;
                          const manageable = canManage(entry);
                          const isEditing = editingId === entry.id && draft;
                          return (
                            <div
                              key={entry.id}
                              style={{
                                border: "1px solid var(--tc-border)",
                                borderRadius: 12,
                                padding: "10px 12px",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  gap: 12,
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                }}
                              >
                                <div>
                                  <Link
                                    href={`/control/projects/${entry.projectId}/tasks/${entry.taskId}`}
                                  >
                                    {entry.taskTitle}
                                  </Link>
                                  <span className={styles.cellMuted}>
                                    {" "}
                                    · {entry.projectName}
                                  </span>
                                  <p
                                    className={styles.cardMeta}
                                    style={{ marginTop: 3 }}
                                  >
                                    {entry.note ?? "No note"}
                                  </p>
                                </div>
                                <div
                                  style={{
                                    display: "flex",
                                    gap: 8,
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <span className={styles.cellStrong}>
                                    {formatMinutes(entryMinutes(entry, nowMs))}
                                  </span>
                                  {running ? (
                                    <span
                                      className={`${styles.badge} ${styles.badgeAmber}`}
                                    >
                                      Running
                                    </span>
                                  ) : entry.billable ? (
                                    <span
                                      className={`${styles.badge} ${styles.badgeGreen}`}
                                    >
                                      Billable
                                    </span>
                                  ) : (
                                    <span className={styles.badge}>
                                      Non-billable
                                    </span>
                                  )}
                                  {manageable && !isEditing && (
                                    <>
                                      <button
                                        type="button"
                                        className={`${styles.btnGhost} ${styles.btnSmall}`}
                                        onClick={() => startEdit(entry)}
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        className={`${styles.btnDanger} ${styles.btnSmall}`}
                                        disabled={busyId === entry.id}
                                        onClick={() => void removeEntry(entry)}
                                      >
                                        Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                              {isEditing && draft && (
                                <div
                                  className={styles.form}
                                  style={{ marginTop: 12 }}
                                >
                                  <div className={styles.formRow}>
                                    <label className={styles.field}>
                                      <span className={styles.label}>
                                        Minutes *
                                      </span>
                                      <input
                                        className={styles.input}
                                        type="number"
                                        min="1"
                                        step="1"
                                        disabled={running}
                                        value={draft.minutes}
                                        onChange={(event) =>
                                          setDraft({
                                            ...draft,
                                            minutes: event.target.value,
                                          })
                                        }
                                      />
                                    </label>
                                    <label className={styles.field}>
                                      <span className={styles.label}>Date</span>
                                      <input
                                        className={styles.input}
                                        type="date"
                                        disabled={running}
                                        value={draft.loggedOn}
                                        onChange={(event) =>
                                          setDraft({
                                            ...draft,
                                            loggedOn: event.target.value,
                                          })
                                        }
                                      />
                                    </label>
                                  </div>
                                  <label className={styles.field}>
                                    <span className={styles.label}>Note</span>
                                    <input
                                      className={styles.input}
                                      value={draft.note}
                                      onChange={(event) =>
                                        setDraft({
                                          ...draft,
                                          note: event.target.value,
                                        })
                                      }
                                    />
                                  </label>
                                  <label className={styles.checkbox}>
                                    <input
                                      type="checkbox"
                                      checked={draft.billable}
                                      onChange={(event) =>
                                        setDraft({
                                          ...draft,
                                          billable: event.target.checked,
                                        })
                                      }
                                    />
                                    Billable
                                  </label>
                                  {running && (
                                    <p className={styles.cardMeta}>
                                      Stop the timer to change its duration or
                                      date.
                                    </p>
                                  )}
                                  <div
                                    style={{ display: "flex", gap: 8 }}
                                  >
                                    <button
                                      type="button"
                                      className={`${styles.btnPrimary} ${styles.btnSmall}`}
                                      disabled={busyId === entry.id}
                                      onClick={() => void saveEdit(entry)}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className={`${styles.btnGhost} ${styles.btnSmall}`}
                                      onClick={() => {
                                        setEditingId(null);
                                        setDraft(null);
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ) : null,
              ];
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className={styles.cellStrong}>Team total</td>
              {weekDays.map((date) => (
                <td key={date} className={styles.cellStrong}>
                  {formatMinutes(dayTotal(date))}
                </td>
              ))}
              <td className={styles.cellStrong}>
                {formatMinutes(teamTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
