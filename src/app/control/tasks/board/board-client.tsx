"use client";

import Link from "next/link";
import { useState, type DragEvent } from "react";
import { moveTaskStatus } from "./actions";
import styles from "../../ui/ui.module.css";

export type BoardStatus =
  | "todo"
  | "in_progress"
  | "review"
  | "blocked"
  | "done";

export type BoardTask = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  status: BoardStatus;
  priority: "low" | "medium" | "high" | "urgent";
  assigneeName: string | null;
  dueDate: string | null;
  estimateMinutes: number | null;
  overdue: boolean;
};

function formatEstimate(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

export type BoardColumn = {
  status: BoardStatus;
  label: string;
};

const PRIORITY_CLASS: Record<BoardTask["priority"], string> = {
  low: styles.badge,
  medium: `${styles.badge} ${styles.badgePurple}`,
  high: `${styles.badge} ${styles.badgeAmber}`,
  urgent: `${styles.badge} ${styles.badgeRed}`,
};

function formatDueDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export default function TaskBoard({
  columns,
  tasks,
}: {
  columns: BoardColumn[];
  tasks: BoardTask[];
}) {
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);

  const tasksByStatus = new Map<string, BoardTask[]>();
  for (const column of columns) {
    tasksByStatus.set(column.status, []);
  }
  for (const task of tasks) {
    tasksByStatus.get(task.status)?.push(task);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(event: DragEvent<HTMLElement>, status: string) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStatus(status);
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: BoardStatus) {
    event.preventDefault();
    setDragOverStatus(null);

    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId) {
      return;
    }

    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.status === status) {
      return;
    }

    const formData = new FormData();
    formData.set("task_id", taskId);
    formData.set("status", status);
    void moveTaskStatus(formData);
  }

  return (
    <div className={styles.board}>
      {columns.map((column) => {
        const columnTasks = tasksByStatus.get(column.status) ?? [];
        const isDragOver = dragOverStatus === column.status;

        return (
          <section
            key={column.status}
            className={styles.column}
            style={
              isDragOver
                ? {
                    borderColor: "rgba(255, 77, 77, 0.65)",
                    background: "rgba(239, 68, 68, 0.08)",
                  }
                : undefined
            }
            onDragOver={(event) => handleDragOver(event, column.status)}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(event) => handleDrop(event, column.status)}
          >
            <header className={styles.columnHead}>
              <h2 className={styles.columnTitle}>{column.label}</h2>
              <span className={styles.columnMeta}>
                {columnTasks.length}{" "}
                {columnTasks.length === 1 ? "task" : "tasks"}
              </span>
            </header>

            {columnTasks.map((task) => (
              <article
                key={task.id}
                className={styles.card}
                draggable
                onDragStart={(event) => handleDragStart(event, task.id)}
              >
                <h3 className={styles.cardTitle}>
                  <Link
                    href={`/control/projects/${task.projectId}/tasks/${task.id}`}
                    draggable={false}
                    style={{ color: "inherit", textDecoration: "none" }}
                  >
                    {task.title}
                  </Link>
                </h3>
                <p className={styles.cardMeta}>{task.projectName}</p>
                <div
                  className={styles.linkRow}
                  style={{ marginTop: 8, flexWrap: "wrap", gap: 6 }}
                >
                  <span className={PRIORITY_CLASS[task.priority]}>
                    {task.priority}
                  </span>
                  {task.assigneeName && (
                    <span className={styles.badge}>
                      {initials(task.assigneeName)} · {task.assigneeName}
                    </span>
                  )}
                  {task.estimateMinutes != null && task.estimateMinutes > 0 && (
                    <span className={styles.badge}>
                      Est {formatEstimate(task.estimateMinutes)}
                    </span>
                  )}
                  {task.dueDate && (
                    <span
                      className={styles.cardMeta}
                      style={
                        task.overdue
                          ? { color: "var(--tc-red, #f87171)" }
                          : undefined
                      }
                    >
                      Due {formatDueDate(task.dueDate)}
                      {task.overdue ? " · overdue" : ""}
                    </span>
                  )}
                </div>
              </article>
            ))}

            {columnTasks.length === 0 && (
              <p
                className={styles.cardMeta}
                style={{ textAlign: "center", padding: "10px 0" }}
              >
                No tasks here yet.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
