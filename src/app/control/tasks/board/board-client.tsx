"use client";

import { useRef, useState, type DragEvent } from "react";
import { formatMinutes } from "@/lib/control/people";
import {
  BOARD_STATUS_VALUES,
  statusMeta,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewTask,
} from "@/types/control/task-view";
import { Avatar, PriorityFlag, dueLabel, isOverdue, todayStr } from "../../ui/task-bits";
import TaskModal from "../../ui/task-modal";
import { TaskToast, useTaskState } from "../../ui/task-list";
import kit from "../../ui/ui.module.css";
import styles from "../../ui/task-list.module.css";

/**
 * Cross-project task board over the shared optimistic task store.
 * Cards are compact ClickUp-style (flag, avatar, due chip, subtask
 * progress, estimate); dragging changes status, a plain click opens
 * the task modal (the dragInProgress ref keeps the two apart, the
 * same pattern the pipeline board uses).
 */
export default function TaskBoard({
  initialTasks,
  members,
  currentUserId,
}: {
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
}) {
  const state = useTaskState(initialTasks);
  const { tasks } = state;
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatusValue | null>(
    null
  );
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const dragInProgress = useRef(false);
  const today = todayStr();

  const memberName = (userId: string | null) =>
    userId
      ? (members.find((member) => member.id === userId)?.name ?? "Team member")
      : null;

  const modalTask = modalTaskId
    ? (tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  const tasksByStatus = new Map<TaskStatusValue, TaskViewTask[]>();
  for (const status of BOARD_STATUS_VALUES) tasksByStatus.set(status, []);
  for (const task of tasks) {
    tasksByStatus.get(task.status as TaskStatusValue)?.push(task);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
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
    void state.applyPatch(taskId, { status });
  }

  function handleCardClick(taskId: string) {
    if (dragInProgress.current) return;
    setModalTaskId(taskId);
  }

  return (
    <>
      <div className={kit.board}>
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
                      borderColor: "rgba(255, 77, 77, 0.65)",
                      background: "rgba(239, 68, 68, 0.08)",
                    }
                  : undefined
              }
              onDragOver={(event) => handleDragOver(event, status)}
              onDragLeave={() => setDragOverStatus(null)}
              onDrop={(event) => handleDrop(event, status)}
            >
              <header className={kit.columnHead}>
                <h2 className={kit.columnTitle}>
                  <span
                    className={styles.pillDot}
                    style={{ background: meta.color, marginRight: 7 }}
                  />
                  {meta.label}
                </h2>
                <span className={kit.columnMeta}>
                  {columnTasks.length}{" "}
                  {columnTasks.length === 1 ? "task" : "tasks"}
                </span>
              </header>

              {columnTasks.map((task) => {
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
                    <p className={styles.boardCardTitle}>{task.title}</p>
                    {task.projectName && (
                      <p className={styles.boardCardProject}>
                        {task.projectName}
                      </p>
                    )}
                    <div className={styles.boardCardRow}>
                      <PriorityFlag priority={task.priority} size={14} />
                      {task.dueDate && (
                        <span
                          className={`${styles.dueChip} ${overdue ? styles.dueChipOverdue : task.dueDate === today ? styles.dueChipToday : ""}`}
                        >
                          {dueLabel(task.dueDate, today)}
                          {overdue ? " · overdue" : ""}
                        </span>
                      )}
                      {task.estimateMinutes != null &&
                        task.estimateMinutes > 0 && (
                          <span className={styles.miniChip}>
                            ⏱ {formatMinutes(task.estimateMinutes)}
                          </span>
                        )}
                      {task.runningEntry && (
                        <span
                          className={styles.miniChip}
                          style={{ color: "#86efac" }}
                        >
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
              })}

              {columnTasks.length === 0 && (
                <p
                  className={kit.cardMeta}
                  style={{ textAlign: "center", padding: "10px 0" }}
                >
                  No tasks here yet.
                </p>
              )}
            </section>
          );
        })}
      </div>

      {modalTask && (
        <TaskModal
          task={modalTask}
          members={members}
          currentUserId={currentUserId}
          onClose={() => setModalTaskId(null)}
          applyPatch={state.applyPatch}
          applySubtasks={state.applySubtasks}
          applyAddSubtask={state.applyAddSubtask}
          applyConfirmSubtask={state.applyConfirmSubtask}
          applyRollbackSubtask={state.applyRollbackSubtask}
          applyTime={state.applyTime}
          applyDelete={state.applyDelete}
          onError={state.showToast}
        />
      )}
      <TaskToast message={state.toast} />
    </>
  );
}
