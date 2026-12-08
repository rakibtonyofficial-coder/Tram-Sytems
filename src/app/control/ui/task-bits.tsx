"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  AlignLeft,
  AtSign,
  CalendarDays,
  CircleDot,
  Hash,
  Link2,
  ListChecks,
  Phone,
  SquareCheck,
} from "lucide-react";
import { formatMinutes } from "@/lib/control/people";
import type { TaskPriority } from "@/types/control/projects";
import {
  PRIORITY_META,
  TASK_STATUS_META,
  avatarColor,
  initialsOf,
  priorityMeta,
  statusMeta,
  type TaskCustomFieldType,
  type TaskStatusValue,
  type TaskViewMember,
} from "@/types/control/task-view";
import styles from "./task-list.module.css";

export function Avatar({
  userId,
  name,
  size = 24,
}: {
  userId: string;
  name: string;
  size?: number;
}) {
  return (
    <span
      className={styles.avatar}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.42)),
        background: `linear-gradient(135deg, ${avatarColor(userId)}, ${avatarColor(`${userId}x`)})`,
      }}
      title={name}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

export function StatusPill({
  status,
  onClick,
}: {
  status: string;
  onClick?: () => void;
}) {
  const meta = statusMeta(status);
  const content = (
    <>
      <span className={styles.pillDot} style={{ background: meta.color }} />
      {meta.label}
    </>
  );
  const style = {
    color: meta.color,
    borderColor: `${meta.color}59`,
    background: `${meta.color}17`,
  };
  if (!onClick) {
    return (
      <span className={styles.pill} style={style}>
        {content}
      </span>
    );
  }
  return (
    <button type="button" className={styles.pill} style={style} onClick={onClick}>
      {content}
    </button>
  );
}

export function PriorityFlag({
  priority,
  size = 15,
}: {
  priority: string;
  size?: number;
}) {
  const meta = priorityMeta(priority);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={`${meta.label} priority`}
      style={{ flex: "none", display: "block" }}
    >
      <path
        d="M6 21.5v-19"
        stroke={meta.color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M6 3.8h11.2l-2.6 3.9 2.6 3.9H6z" fill={meta.color} />
    </svg>
  );
}

/**
 * Popover menu anchored to its trigger. The caller keeps the trigger
 * and this menu inside a relatively-positioned wrapper (the trigger
 * handlers live in the caller); this renders the click-away backdrop
 * and the panel itself.
 */
export function Menu({
  open,
  onClose,
  align = "left",
  children,
}: {
  open: boolean;
  onClose: () => void;
  align?: "left" | "right";
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <button
        type="button"
        className={styles.menuBackdrop}
        aria-hidden="true"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        className={`${styles.menu} ${align === "right" ? styles.menuRight : ""}`}
        role="menu"
      >
        {children}
      </div>
    </>
  );
}

const DUE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const DUE_FORMAT_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Stable during prerender; hydrate the local day after mount. */
export function useToday(): string {
  const [today, setToday] = useState("1970-01-01");
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setToday(todayStr()));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return today;
}

export function dueLabel(dueDate: string, today: string): string {
  if (dueDate === today) return "Today";
  const parsed = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dueDate;
  return dueDate.slice(0, 4) === today.slice(0, 4)
    ? DUE_FORMAT.format(parsed)
    : DUE_FORMAT_YEAR.format(parsed);
}

export function isOverdue(
  dueDate: string | null,
  status: string,
  today: string
): boolean {
  return (
    !!dueDate && dueDate < today && status !== "done" && status !== "cancelled"
  );
}

/* ============================================================
   Shared picker menus + blocked badge — used by the list rows,
   the task modal and the full task page so every surface edits
   fields (and asks about open blockers) the same way. Each
   component renders the CONTENT of a <Menu> popover; the caller
   owns the trigger and the Menu wrapper.
   ============================================================ */

/** Small "⛔ N blocked" badge for list rows and board cards. */
export function BlockedBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className={styles.blockedBadge}
      title={`Waiting on ${count} open blocker${count === 1 ? "" : "s"}`}
    >
      ⛔ {count} blocked
    </span>
  );
}

/**
 * The completion guard for flows without a menu (board drag,
 * detail-page checkbox): ask before completing a task whose
 * blockers are still open. Returns true when the caller may
 * proceed. Menu-based flows use StatusPickerMenu's inline
 * confirm instead.
 */
export function confirmCompleteDespiteBlockers(
  task: { openBlockerCount: number },
  nextStatus: string
): boolean {
  if (nextStatus !== "done" || task.openBlockerCount <= 0) return true;
  if (typeof window === "undefined") return true;
  return window.confirm(
    `${task.openBlockerCount} blocker${task.openBlockerCount === 1 ? " is" : "s are"} still open — complete this task anyway?`
  );
}

export function StatusPickerMenu({
  current,
  openBlockerCount = 0,
  onPick,
}: {
  current: string;
  openBlockerCount?: number;
  onPick: (status: TaskStatusValue) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div className={styles.menuPad}>
        <p className={styles.menuConfirmText}>
          {openBlockerCount} blocker{openBlockerCount === 1 ? " is" : "s are"}{" "}
          still open — complete anyway?
        </p>
        <div className={styles.menuRow}>
          <button
            type="button"
            className={`${styles.chipBtn} ${styles.chipBtnDanger}`}
            onClick={() => onPick("done")}
          >
            Complete anyway
          </button>
          <button
            type="button"
            className={styles.chipBtn}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <p className={styles.menuLabel}>Status</p>
      {TASK_STATUS_META.map((meta) => (
        <button
          key={meta.value}
          type="button"
          className={`${styles.menuItem} ${current === meta.value ? styles.menuItemCurrent : ""}`}
          onClick={() => {
            if (
              meta.value === "done" &&
              current !== "done" &&
              openBlockerCount > 0
            ) {
              setConfirming(true);
              return;
            }
            onPick(meta.value);
          }}
        >
          <span className={styles.pillDot} style={{ background: meta.color }} />
          {meta.label}
          {current === meta.value && <span className={styles.menuCheck}>✓</span>}
        </button>
      ))}
    </>
  );
}

export function PriorityPickerMenu({
  current,
  onPick,
}: {
  current: string;
  onPick: (priority: TaskPriority) => void;
}) {
  return (
    <>
      <p className={styles.menuLabel}>Priority</p>
      {PRIORITY_META.map((meta) => (
        <button
          key={meta.value}
          type="button"
          className={`${styles.menuItem} ${current === meta.value ? styles.menuItemCurrent : ""}`}
          onClick={() => onPick(meta.value)}
        >
          <PriorityFlag priority={meta.value} />
          {meta.label}
          {current === meta.value && <span className={styles.menuCheck}>✓</span>}
        </button>
      ))}
    </>
  );
}

export function AssigneePickerMenu({
  current,
  members,
  currentUserId,
  onPick,
}: {
  current: string | null;
  members: TaskViewMember[];
  currentUserId?: string;
  onPick: (userId: string | null) => void;
}) {
  return (
    <>
      <p className={styles.menuLabel}>Assign to</p>
      <button
        type="button"
        className={`${styles.menuItem} ${!current ? styles.menuItemCurrent : ""}`}
        onClick={() => onPick(null)}
      >
        <span className={styles.avatarEmpty}>?</span>
        Unassigned
        {!current && <span className={styles.menuCheck}>✓</span>}
      </button>
      {members.map((member) => (
        <button
          key={member.id}
          type="button"
          className={`${styles.menuItem} ${current === member.id ? styles.menuItemCurrent : ""}`}
          onClick={() => onPick(member.id)}
        >
          <Avatar userId={member.id} name={member.name} size={20} />
          {member.name}
          {currentUserId && member.id === currentUserId ? " (you)" : ""}
          {current === member.id && <span className={styles.menuCheck}>✓</span>}
        </button>
      ))}
    </>
  );
}

export function DatePickerMenu({
  value,
  label,
  onPick,
}: {
  value: string | null;
  label: string;
  onPick: (date: string | null) => void;
}) {
  const today = useToday();
  return (
    <div className={styles.menuPad}>
      <p className={styles.menuLabel}>{label}</p>
      <input
        type="date"
        className={styles.menuInput}
        value={value ?? ""}
        onChange={(event) => onPick(event.target.value || null)}
      />
      <div className={styles.menuRow}>
        <button
          type="button"
          className={styles.chipBtn}
          onClick={() => onPick(today)}
        >
          Today
        </button>
        {value && (
          <button
            type="button"
            className={styles.chipBtn}
            onClick={() => onPick(null)}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

export function EstimatePickerMenu({
  current,
  onCommit,
}: {
  current: number | null;
  onCommit: (minutes: number | null) => void;
}) {
  const [draft, setDraft] = useState(current != null ? String(current) : "");
  return (
    <div className={styles.menuPad}>
      <p className={styles.menuLabel}>Estimate (minutes)</p>
      <input
        type="number"
        min="0"
        step="15"
        className={styles.menuInput}
        placeholder="Minutes"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            const parsed = Number.parseInt(draft, 10);
            onCommit(
              Number.isFinite(parsed) && parsed >= 0 ? parsed : null
            );
          }
        }}
      />
      <div className={styles.menuRow}>
        {[30, 60, 120, 240, 480].map((minutes) => (
          <button
            key={minutes}
            type="button"
            className={styles.chipBtn}
            onClick={() => onCommit(minutes)}
          >
            {formatMinutes(minutes)}
          </button>
        ))}
        {current != null && (
          <button
            type="button"
            className={styles.chipBtn}
            onClick={() => onCommit(null)}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   Custom-field helpers — the small type glyph shown in table
   headers and property pickers (Notion-style), and the shared
   multi-select menu content used by the list cell editor and
   the task page property editor.
   ============================================================ */

export function CustomFieldTypeIcon({
  type,
  size = 13,
}: {
  type: TaskCustomFieldType;
  size?: number;
}) {
  const props = { size, "aria-hidden": true as const };
  switch (type) {
    case "number":
      return <Hash {...props} />;
    case "date":
      return <CalendarDays {...props} />;
    case "checkbox":
      return <SquareCheck {...props} />;
    case "dropdown":
      return <CircleDot {...props} />;
    case "multi_select":
      return <ListChecks {...props} />;
    case "url":
      return <Link2 {...props} />;
    case "email":
      return <AtSign {...props} />;
    case "phone":
      return <Phone {...props} />;
    default:
      return <AlignLeft {...props} />;
  }
}

/**
 * Menu content for editing a multi-select value: one checkable
 * row per option. Toggling calls onChange with the full next
 * array (callers persist it through the normal patch path).
 */
export function MultiSelectMenu({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: string[];
  values: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <>
      <p className={styles.menuLabel}>{label}</p>
      {options.length === 0 && (
        <p className={styles.menuConfirmText}>No options defined.</p>
      )}
      {options.map((option) => {
        const checked = values.includes(option);
        return (
          <button
            key={option}
            type="button"
            className={`${styles.menuItem} ${checked ? styles.menuItemCurrent : ""}`}
            aria-pressed={checked}
            onClick={() =>
              onChange(
                checked
                  ? values.filter((item) => item !== option)
                  : [...values, option]
              )
            }
          >
            <span className={styles.filterCheck}>{checked ? "✓" : ""}</span>
            {option}
          </button>
        );
      })}
      {values.length > 0 && (
        <button
          type="button"
          className={styles.filterClear}
          onClick={() => onChange([])}
        >
          Clear selection
        </button>
      )}
    </>
  );
}
