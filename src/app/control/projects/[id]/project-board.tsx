"use client";

import { useState, type DragEvent } from "react";
import Link from "next/link";
import { TASK_STATUSES, type TaskPriority, type TaskStatus } from "@/types/control/projects";
import { moveTask } from "./actions";
import styles from "./project-board.module.css";

export type BoardTask = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeName: string | null;
  subtaskCount: number;
};

export type ProjectBoardProps = {
  projectId: string;
  tasks: BoardTask[];
};

const PRIORITY_CLASS: Record<TaskPriority, string> = {
  low: styles.priorityLow,
  medium: styles.priorityMedium,
  high: styles.priorityHigh,
  urgent: styles.priorityUrgent,
};

function formatDate(date: string): string {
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

export default function ProjectBoard({ projectId, tasks }: ProjectBoardProps) {
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  const tasksByStatus = new Map<TaskStatus, BoardTask[]>();
  for (const status of TASK_STATUSES) {
    tasksByStatus.set(status.value, []);
  }
  for (const task of tasks) {
    tasksByStatus.get(task.status)?.push(task);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(event: DragEvent<HTMLElement>, status: TaskStatus) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStatus(status);
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: TaskStatus) {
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
    formData.set("project_id", projectId);
    formData.set("status", status);
    void moveTask(formData);
  }

  return (
    <div className={styles.board}>
      {TASK_STATUSES.map((status) => {
        const columnTasks = tasksByStatus.get(status.value) ?? [];
        const isDragOver = dragOverStatus === status.value;

        return (
          <section
            key={status.value}
            className={`${styles.column} ${isDragOver ? styles.columnDragOver : ""}`}
            onDragOver={(event) => handleDragOver(event, status.value)}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(event) => handleDrop(event, status.value)}
          >
            <header className={styles.columnHeader}>
              <h3 className={styles.columnTitle}>{status.label}</h3>
              <span className={styles.countBadge}>{columnTasks.length}</span>
            </header>

            <div className={styles.columnBody}>
              {columnTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/control/projects/${projectId}/tasks/${task.id}`}
                  className={styles.card}
                  draggable
                  onDragStart={(event) => handleDragStart(event, task.id)}
                >
                  <p className={styles.cardTitle}>{task.title}</p>
                  <div className={styles.cardRow}>
                    <span className={`${styles.badge} ${PRIORITY_CLASS[task.priority]}`}>
                      {task.priority}
                    </span>
                    {task.subtaskCount > 0 && (
                      <span className={styles.badge}>
                        {task.subtaskCount} subtask{task.subtaskCount === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  {task.assigneeName && (
                    <p className={styles.cardMeta}>{task.assigneeName}</p>
                  )}
                  {task.dueDate && (
                    <p className={styles.cardMeta}>Due {formatDate(task.dueDate)}</p>
                  )}
                </Link>
              ))}

              {columnTasks.length === 0 && (
                <p className={styles.emptyColumn}>No tasks here yet.</p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
