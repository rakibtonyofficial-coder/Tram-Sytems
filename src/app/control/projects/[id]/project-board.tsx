"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { formatMinutes } from "@/lib/control/people";
import { quickAddTaskInline } from "../../tasks/inline-actions";
import { makeTempId } from "../../ui/task-list";
import {
  BOARD_STATUS_VALUES,
  statusMeta,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewTask,
} from "@/types/control/task-view";
import {
  Avatar,
  BlockedBadge,
  PriorityFlag,
  confirmCompleteDespiteBlockers,
  dueLabel,
  isOverdue,
  todayStr,
} from "../../ui/task-bits";
import kit from "../../ui/ui.module.css";
import styles from "../../ui/task-list.module.css";

/**
 * Project board, ClickUp-style: compact cards (priority flag,
 * assignee avatar, due chip, subtask progress, estimate) over the
 * shared task state. Dragging a card changes its status through the
 * owner's optimistic patch; a plain click opens the task modal.
 * The dragInProgress ref keeps a drag from also firing the click,
 * mirroring the pipeline board.
 */
export type ProjectBoardProps = {
  tasks: TaskViewTask[];
  members: TaskViewMember[];
  onMove: (taskId: string, status: TaskStatusValue) => void;
  onOpen: (taskId: string) => void;
  /** Project the column quick-adds create in. Defaults to the project
   *  of the tasks on the board (they all share one). */
  projectId?: string;
  /** Optimistic-store hooks from the owner's useTaskState (project-tasks
   *  passes applyOptimisticAdd / applyConfirmAdd / applyRollbackAdd).
   *  Without them the quick-add still creates through
   *  quickAddTaskInline and refreshes the route so the card appears. */
  onQuickAddTask?: (task: TaskViewTask) => void;
  onConfirmQuickAdd?: (tempId: string, task: TaskViewTask) => void;
  onRollbackQuickAdd?: (tempId: string) => void;
  onError?: (message: string) => void;
};

/** Per-column "+ Add" footer (title input, Enter submits). */
function BoardColumnAdd({
  status,
  onAdd,
}: {
  status: TaskStatusValue;
  onAdd: (status: TaskStatusValue, title: string) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    setTitle("");
    void onAdd(status, trimmed).then((ok) => {
      if (!ok) setTitle(trimmed);
    });
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        borderTop: "1px solid #E6DCCB",
        paddingTop: 10,
      }}
    >
      <span style={{ color: "var(--tc-subtle)", fontSize: 15 }}>+</span>
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
        placeholder="Add a task…"
        aria-label={`Add a task in ${status}`}
        style={{
          flex: 1,
          minWidth: 0,
          background: "transparent",
          border: "none",
          outline: "none",
          color: "var(--tc-text)",
          font: "inherit",
          fontSize: 13,
          padding: "4px 2px",
        }}
      />
    </div>
  );
}

export default function ProjectBoard({
  tasks,
  members,
  onMove,
  onOpen,
  projectId: projectIdProp,
  onQuickAddTask,
  onConfirmQuickAdd,
  onRollbackQuickAdd,
  onError,
}: ProjectBoardProps) {
  const router = useRouter();
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatusValue | null>(
    null
  );
  const [cancelledExpanded, setCancelledExpanded] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const dragInProgress = useRef(false);
  const today = todayStr();

  const projectId = projectIdProp ?? tasks[0]?.projectId;

  function reportError(message: string) {
    if (onError) onError(message);
    else setLocalError(message);
  }

  /** Column quick-add: optimistic temp card through the owner's store
   *  hooks when wired; otherwise create + route refresh. */
  async function handleQuickAdd(
    status: TaskStatusValue,
    title: string
  ): Promise<boolean> {
    if (!projectId) {
      reportError("Pick a project for the new task first.");
      return false;
    }
    const tempId = makeTempId("task");
    const now = new Date().toISOString();
    const temp: TaskViewTask = {
      id: tempId,
      projectId,
      projectName: null,
      taskTypeId: null,
      customFieldValues: {},
      icon: null,
      blocks: [],
      title,
      description: null,
      status,
      priority: "medium",
      assignedTo: null,
      createdBy: null,
      startDate: null,
      dueDate: null,
      estimateMinutes: null,
      position: 0,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      openBlockerCount: 0,
      loggedMinutes: 0,
      runningEntry: null,
      subtasks: [],
    };
    onQuickAddTask?.(temp);
    try {
      const result = await quickAddTaskInline(projectId, title, status);
      if (result.ok) {
        if (onConfirmQuickAdd) onConfirmQuickAdd(tempId, result.task);
        else if (!onQuickAddTask) router.refresh();
        return true;
      }
      onRollbackQuickAdd?.(tempId);
      reportError(result.error);
      return false;
    } catch {
      onRollbackQuickAdd?.(tempId);
      reportError("Could not save. Your change was undone.");
      return false;
    }
  }

  const memberName = (userId: string | null) =>
    userId
      ? (members.find((member) => member.id === userId)?.name ?? "Team member")
      : null;

  const tasksByStatus = new Map<TaskStatusValue, TaskViewTask[]>();
  for (const status of BOARD_STATUS_VALUES) tasksByStatus.set(status, []);
  for (const task of tasks) {
    tasksByStatus.get(task.status as TaskStatusValue)?.push(task);
  }
  // Cancelled is not a BOARD_STATUS_VALUES column: it renders as a
  // collapsed strip at the board's right edge (below) instead.
  const cancelledTasks = tasks.filter((task) => task.status === "cancelled");

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
    // Click fires after dragend on some browsers; keep the guard up
    // for a beat so a drop never also opens the modal.
    setTimeout(() => {
      dragInProgress.current = false;
    }, 60);
  }

  function handleDragOver(
    event: DragEvent<HTMLElement>,
    status: TaskStatusValue
  ) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStatus(status);
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: TaskStatusValue) {
    event.preventDefault();
    setDragOverStatus(null);
    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.status === status) return;
    if (!confirmCompleteDespiteBlockers(task, status)) return;
    onMove(taskId, status);
  }

  function handleCardClick(taskId: string) {
    if (dragInProgress.current) return;
    onOpen(taskId);
  }

  function renderCard(task: TaskViewTask) {
    const overdue = isOverdue(task.dueDate, task.status, today);
    const subtaskDone = task.subtasks.filter(
      (sub) => sub.status === "done"
    ).length;
    const name = memberName(task.assignedTo);
    return (
      <article
        key={task.id}
        className={styles.boardCard}
        draggable
        onDragStart={(event) => handleDragStart(event, task.id)}
        onDragEnd={handleDragEnd}
        onClick={() => handleCardClick(task.id)}
        title="Open task"
      >
        <p className={styles.boardCardTitle}>{task.icon ? `${task.icon} ` : ""}{task.title}</p>
        <div className={styles.boardCardRow}>
          <PriorityFlag priority={task.priority} size={14} />
          <BlockedBadge count={task.openBlockerCount} />
          {task.dueDate && (
            <span
              className={`${styles.dueChip} ${overdue ? styles.dueChipOverdue : task.dueDate === today ? styles.dueChipToday : ""}`}
            >
              {dueLabel(task.dueDate, today)}
              {overdue ? " · overdue" : ""}
            </span>
          )}
          {task.estimateMinutes != null && task.estimateMinutes > 0 && (
            <span className={styles.miniChip}>
              ⏱ {formatMinutes(task.estimateMinutes)}
            </span>
          )}
          {task.runningEntry && (
            <span className={styles.miniChip} style={{ color: "#12805C" }}>
              ● timer
            </span>
          )}
        </div>
        <div className={styles.boardCardFoot}>
          {task.subtasks.length > 0 ? (
            <span className={styles.subProgress}>
              ☰ {subtaskDone}/{task.subtasks.length}
              <span className={styles.subProgressTrack}>
                <span
                  className={styles.subProgressFill}
                  style={{
                    width: `${Math.round((subtaskDone / task.subtasks.length) * 100)}%`,
                  }}
                />
              </span>
            </span>
          ) : (
            <span />
          )}
          {task.assignedTo && name ? (
            <Avatar userId={task.assignedTo} name={name} size={22} />
          ) : null}
        </div>
      </article>
    );
  }

  return (
    <>
      {localError && (
        <p style={{ color: "#B42318", fontSize: 13, margin: "0 0 10px" }}>
          {localError}
        </p>
      )}
      <div
        style={{ display: "flex", gap: 16, alignItems: "flex-start" }}
      >
        <div className={kit.board} style={{ flex: 1, minWidth: 0 }}>
      {BOARD_STATUS_VALUES.map((status) => {
        const columnTasks = tasksByStatus.get(status) ?? [];
        const meta = statusMeta(status);
        const isDragOver = dragOverStatus === status;
        return (
          <section
            key={status}
            className={kit.column}
            style={
              isDragOver
                ? {
                    borderColor: "rgba(217, 45, 32, 0.65)",
                    background: "rgba(217, 45, 32, 0.08)",
                  }
                : undefined
            }
            onDragOver={(event) => handleDragOver(event, status)}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(event) => handleDrop(event, status)}
          >
            <header className={kit.columnHead}>
              <h3 className={kit.columnTitle}>
                <span
                  className={styles.pillDot}
                  style={{ background: meta.color, marginRight: 7 }}
                />
                {meta.label}
              </h3>
              <span className={kit.columnMeta}>{columnTasks.length}</span>
            </header>

            {columnTasks.map(renderCard)}

            {columnTasks.length === 0 && (
              <p
                className={kit.cardMeta}
                style={{
                  textAlign: "center",
                  padding: "18px 8px",
                  border: "1px dashed var(--tc-border)",
                  borderRadius: 12,
                }}
              >
                No tasks here yet.
              </p>
            )}
            <BoardColumnAdd status={status} onAdd={handleQuickAdd} />
          </section>
        );
      })}
        </div>

        {cancelledExpanded ? (
          <section
            className={kit.column}
            style={{ flex: "0 0 280px", width: 280 }}
            onDragOver={(event) => handleDragOver(event, "cancelled")}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(event) => handleDrop(event, "cancelled")}
          >
            <header className={kit.columnHead}>
              <h3 className={kit.columnTitle}>
                <span
                  className={styles.pillDot}
                  style={{
                    background: statusMeta("cancelled").color,
                    marginRight: 7,
                  }}
                />
                {statusMeta("cancelled").label}
              </h3>
              <span className={kit.columnMeta}>
                {cancelledTasks.length}
                <button
                  type="button"
                  onClick={() => setCancelledExpanded(false)}
                  aria-label="Collapse the Cancelled column"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--tc-muted)",
                    cursor: "pointer",
                    font: "inherit",
                    padding: "0 0 0 6px",
                  }}
                >
                  »
                </button>
              </span>
            </header>
            {cancelledTasks.map(renderCard)}
            {cancelledTasks.length === 0 && (
              <p
                className={kit.cardMeta}
                style={{ textAlign: "center", padding: "10px 0" }}
              >
                No tasks here yet.
              </p>
            )}
            <BoardColumnAdd status="cancelled" onAdd={handleQuickAdd} />
          </section>
        ) : (
          <button
            type="button"
            onClick={() => setCancelledExpanded(true)}
            onDragOver={(event) => handleDragOver(event, "cancelled")}
            onDrop={(event) => handleDrop(event, "cancelled")}
            aria-label={`Expand the Cancelled column, ${cancelledTasks.length} tasks`}
            title="Cancelled — click to expand"
            style={{
              flex: "0 0 44px",
              width: 44,
              alignSelf: "stretch",
              minHeight: 180,
              background: "rgba(87, 70, 44, 0.04)",
              border: `1px solid ${dragOverStatus === "cancelled" ? "rgba(217, 45, 32, 0.65)" : "var(--tc-border)"}`,
              borderRadius: 18,
              color: "var(--tc-muted)",
              cursor: "pointer",
              writingMode: "vertical-rl",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              font: "inherit",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              padding: "14px 0",
            }}
          >
            <span
              className={styles.pillDot}
              style={{ background: statusMeta("cancelled").color }}
            />
            Cancelled · {cancelledTasks.length}
          </button>
        )}
      </div>
    </>
  );
}
