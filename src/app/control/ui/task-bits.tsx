"use client";

import type { ReactNode } from "react";
import {
  avatarColor,
  initialsOf,
  priorityMeta,
  statusMeta,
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
