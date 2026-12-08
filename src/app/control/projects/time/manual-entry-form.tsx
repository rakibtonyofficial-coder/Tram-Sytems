"use client";

import { useMemo, useState } from "react";
import { addManualEntry } from "./actions";
import type { TimerTaskOption } from "./timer-panel";
import styles from "../../ui/ui.module.css";

/**
 * Parse a free-text duration into whole minutes.
 * Accepts: "1h 30m" → 90, "90m" → 90, "45" → 45 (bare = minutes),
 * "1.5h" → 90, "2 hours 15 minutes" → 135, "1:30" → 90 (h:mm).
 * Returns null for anything unparseable or <= 0.
 */
export function parseDurationToMinutes(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/,/g, "");
  if (!s) return null;

  const colon = /^(\d+):([0-5]?\d)$/.exec(s);
  if (colon) {
    const total = Number(colon[1]) * 60 + Number(colon[2]);
    return total > 0 ? total : null;
  }

  // The whole string must be number+unit tokens ("1h", "30m", "45").
  const tokenPattern = /(\d+(?:\.\d+)?)\s*([a-z]*)/g;
  let total = 0;
  let consumed = "";
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(s)) !== null) {
    const value = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(value)) return null;
    if (unit === "" || unit.startsWith("m")) {
      // Bare numbers and m/min/minute(s) are minutes. (An "m" unit
      // after an hours token is still minutes — "1h 30m".)
      if (unit !== "" && !/^(m|min|mins|minute|minutes)$/.test(unit)) {
        return null;
      }
      total += value;
    } else if (/^(h|hr|hrs|hour|hours)$/.test(unit)) {
      total += value * 60;
    } else {
      return null;
    }
    consumed += match[0];
  }
  // Reject strings with leftover junk (letters that formed no token).
  if (consumed.replace(/\s+/g, "") !== s.replace(/\s+/g, "")) return null;
  const rounded = Math.round(total);
  return rounded > 0 ? rounded : null;
}

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

export default function ManualEntryForm({
  tasks,
  today,
}: {
  tasks: TimerTaskOption[];
  today: string;
}) {
  const [durationText, setDurationText] = useState("");
  const parsed = useMemo(
    () => parseDurationToMinutes(durationText),
    [durationText],
  );
  const showInvalid = durationText.trim().length > 0 && parsed === null;

  const mine = tasks.filter((task) => task.mine);
  const others = tasks.filter((task) => !task.mine);
  const renderOption = (task: TimerTaskOption) => (
    <option key={task.id} value={task.id}>
      {task.title} · {task.projectName}
    </option>
  );

  return (
    <section
      id="log-time"
      className={styles.plainSection}
      style={{ scrollMarginTop: 90 }}
    >
      <h2 className={styles.plainSectionTitle}>Log time manually</h2>
      <p className={styles.panelHint}>
        For work already done — same entries the task pages create.
      </p>
      <form action={addManualEntry} className={styles.form}>
        <label className={styles.field}>
          <span className={styles.label}>Task *</span>
          <select
            className={styles.select}
            name="task_id"
            required
            defaultValue={tasks[0]?.id ?? ""}
          >
            {mine.length > 0 && (
              <optgroup label="Assigned to me">{mine.map(renderOption)}</optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="All open tasks">
                {others.map(renderOption)}
              </optgroup>
            )}
          </select>
        </label>
        <div className={styles.formRow}>
          <label className={styles.field}>
            <span className={styles.label}>Duration *</span>
            <input
              className={styles.input}
              name="duration_text"
              type="text"
              inputMode="text"
              placeholder="1h 30m, 90m, 45, 1.5h…"
              autoComplete="off"
              required
              value={durationText}
              onChange={(event) => setDurationText(event.target.value)}
            />
            {/* addManualEntry reads "minutes" — the parsed value. */}
            <input
              type="hidden"
              name="minutes"
              value={parsed ?? ""}
            />
            {parsed !== null && (
              <span className={styles.cardMeta}>
                = {parsed} min ({formatMinutes(parsed)})
              </span>
            )}
            {showInvalid && (
              <span className={styles.cardMeta}>
                Could not read that — try 1h 30m, 90m, 45 or 1.5h.
              </span>
            )}
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Date</span>
            <input
              className={styles.input}
              name="logged_on"
              type="date"
              defaultValue={today}
            />
          </label>
        </div>
        <label className={styles.field}>
          <span className={styles.label}>Note</span>
          <input
            className={styles.input}
            name="note"
            placeholder="What did you work on?"
          />
        </label>
        <label className={styles.checkbox}>
          <input type="checkbox" name="billable" defaultChecked />
          Billable
        </label>
        <div>
          <button
            type="submit"
            className={styles.btnPrimary}
            disabled={tasks.length === 0 || parsed === null}
          >
            Log time
          </button>
        </div>
      </form>
    </section>
  );
}
