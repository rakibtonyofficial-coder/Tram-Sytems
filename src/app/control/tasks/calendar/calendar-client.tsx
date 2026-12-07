"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  priorityMeta,
  type TaskViewMember,
  type TaskViewTask,
} from "@/types/control/task-view";
import { quickAddTaskInline } from "../inline-actions";
import { Avatar, PriorityFlag, isOverdue, todayStr } from "../../ui/task-bits";
import TaskModal from "../../ui/task-modal";
import { TaskToast, makeTempId, useTaskState } from "../../ui/task-list";
import listStyles from "../../ui/task-list.module.css";
import styles from "./calendar.module.css";

export type CalendarCell = {
  date: string;
  day: number;
  inMonth: boolean;
};

const MAX_CHIPS = 3;

/**
 * Interactive month grid over the shared optimistic task store.
 * Chips drag between days (due_date patch via the store's
 * applyPatch, which reverts + toasts on failure), a plain click
 * opens the shared task modal, "+N more" opens a per-day popover,
 * and clicking a day's empty area opens an inline quick-create.
 * Undated tasks live in a strip under the grid and can be dragged
 * onto a day to schedule them.
 */
export default function CalendarClient({
  initialTasks,
  members,
  currentUserId,
  projects,
  cells,
  weekdays,
}: {
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
  projects: { id: string; name: string }[];
  cells: CalendarCell[];
  weekdays: string[];
}) {
  const router = useRouter();
  const state = useTaskState(initialTasks);
  const { tasks } = state;
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [popoverDate, setPopoverDate] = useState<string | null>(null);
  const [quickDate, setQuickDate] = useState<string | null>(null);
  const dragInProgress = useRef(false);
  const today = todayStr();

  const memberName = (userId: string | null) =>
    userId
      ? (members.find((member) => member.id === userId)?.name ?? "Team member")
      : null;

  const modalTask = modalTaskId
    ? (tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  const tasksByDay = new Map<string, TaskViewTask[]>();
  const undatedTasks: TaskViewTask[] = [];
  for (const task of tasks) {
    if (task.dueDate) {
      const list = tasksByDay.get(task.dueDate) ?? [];
      list.push(task);
      tasksByDay.set(task.dueDate, list);
    } else {
      undatedTasks.push(task);
    }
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

  function handleDrop(event: DragEvent<HTMLElement>, date: string) {
    event.preventDefault();
    setDragOverDate(null);
    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.dueDate === date) return;
    void state.applyPatch(taskId, { due_date: date });
  }

  function handleChipClick(taskId: string) {
    if (dragInProgress.current) return;
    setPopoverDate(null);
    const task = tasks.find((item) => item.id === taskId);
    if (task) router.push(`/control/projects/${task.projectId}/tasks/${task.id}`);
  }

  // Quick-create: quickAddTaskInline has no due-date parameter, so
  // the task is created first and the date is patched onto the
  // confirmed row through the store (applyPatch reverts + toasts if
  // the date save fails, leaving the task in the undated strip).
  function handleQuickCreate(date: string, projectId: string, title: string) {
    const project = projects.find((item) => item.id === projectId);
    const tempId = makeTempId("task");
    const now = new Date().toISOString();
    const temp: TaskViewTask = {
      id: tempId,
      projectId,
      projectName: project?.name ?? null,
      title,
      description: null,
      status: "todo",
      priority: "medium",
      assignedTo: currentUserId,
      createdBy: currentUserId,
      startDate: null,
      dueDate: date,
      estimateMinutes: null,
      position: 0,
      createdAt: now,
      completedAt: null,
      openBlockerCount: 0,
      loggedMinutes: 0,
      runningEntry: null,
      subtasks: [],
    };
    state.applyOptimisticAdd(temp);
    void (async () => {
      try {
        const result = await quickAddTaskInline(projectId, title, "todo", {
          assignToMe: true,
        });
        if (!result.ok) {
          state.applyRollbackAdd(tempId);
          state.showToast(result.error);
          return;
        }
        state.applyConfirmAdd(tempId, { ...result.task, dueDate: date });
        await state.applyPatch(result.task.id, { due_date: date });
      } catch {
        state.applyRollbackAdd(tempId);
        state.showToast("Could not save. Your change was undone.");
      }
    })();
  }

  function renderChip(task: TaskViewTask) {
    const overdue = isOverdue(task.dueDate, task.status, today);
    const name = memberName(task.assignedTo);
    const meta = priorityMeta(task.priority);
    return (
      <div
        key={task.id}
        className={`${styles.chip} ${task.status === "done" ? styles.chipDone : ""} ${overdue ? styles.chipOverdue : ""}`}
        draggable
        onMouseEnter={() => router.prefetch(`/control/projects/${task.projectId}/tasks/${task.id}`)}
        onDragStart={(event) => handleDragStart(event, task.id)}
        onDragEnd={handleDragEnd}
        onClick={(event) => {
          event.stopPropagation();
          handleChipClick(task.id);
        }}
        title={`${task.title} — ${meta.label} priority${task.projectName ? ` · ${task.projectName}` : ""}`}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter") handleChipClick(task.id);
        }}
      >
        <PriorityFlag priority={task.priority} size={11} />
        <span className={styles.chipTitle}>{task.title}</span>
        {task.assignedTo && name ? (
          <Avatar userId={task.assignedTo} name={name} size={16} />
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className={styles.grid}>
        {weekdays.map((day) => (
          <div key={day} className={styles.weekday}>
            {day}
          </div>
        ))}

        {cells.map((cell, index) => {
          const dayTasks = tasksByDay.get(cell.date) ?? [];
          const isToday = cell.date === today;
          const isDragOver = dragOverDate === cell.date;
          const popoverOpen = popoverDate === cell.date;
          return (
            <div
              key={cell.date}
              className={`${styles.cell} ${cell.inMonth ? "" : styles.cellOutside} ${isToday ? styles.cellToday : ""} ${isDragOver ? styles.cellDragOver : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOverDate(cell.date);
              }}
              onDragLeave={() => setDragOverDate(null)}
              onDrop={(event) => handleDrop(event, cell.date)}
              onClick={() => {
                setPopoverDate(null);
                setQuickDate(cell.date);
              }}
            >
              <div className={styles.dayHead}>
                <span
                  className={`${styles.dayNum} ${isToday ? styles.dayNumToday : ""}`}
                >
                  {cell.day}
                </span>
                {isToday && <span className={styles.todayBadge}>today</span>}
              </div>

              {dayTasks.slice(0, MAX_CHIPS).map(renderChip)}

              {dayTasks.length > MAX_CHIPS && (
                <button
                  type="button"
                  className={styles.moreBtn}
                  onClick={(event) => {
                    event.stopPropagation();
                    setQuickDate(null);
                    setPopoverDate(popoverOpen ? null : cell.date);
                  }}
                >
                  +{dayTasks.length - MAX_CHIPS} more
                </button>
              )}

              {quickDate === cell.date && (
                <QuickCreateForm
                  key={cell.date}
                  projects={projects}
                  onCancel={() => setQuickDate(null)}
                  onSubmit={(projectId, title) => {
                    setQuickDate(null);
                    handleQuickCreate(cell.date, projectId, title);
                  }}
                />
              )}

              {popoverOpen && (
                <>
                  <button
                    type="button"
                    className={styles.popoverBackdrop}
                    aria-label="Close day tasks"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPopoverDate(null);
                    }}
                  />
                  <div
                    className={`${styles.popover} ${index % 7 >= 5 ? styles.popoverRight : ""}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className={styles.popoverHead}>
                      <span>
                        {dayTasks.length} task{dayTasks.length === 1 ? "" : "s"}
                      </span>
                      <button
                        type="button"
                        className={styles.popoverClose}
                        onClick={() => setPopoverDate(null)}
                        aria-label="Close"
                      >
                        ×
                      </button>
                    </div>
                    {dayTasks.map(renderChip)}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {undatedTasks.length > 0 && (
        <div className={styles.strip}>
          <p className={styles.stripLabel}>
            No due date ({undatedTasks.length}) — drag a task onto a day to
            schedule it, or click to open it.
          </p>
          <div className={styles.stripChips}>
            {undatedTasks.map(renderChip)}
          </div>
        </div>
      )}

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
          applyBlockerCount={state.applyBlockerCount}
          applyAddTask={state.applyOptimisticAdd}
          applyDelete={state.applyDelete}
          onError={state.showToast}
        />
      )}
      <TaskToast message={state.toast} />
    </>
  );
}

function QuickCreateForm({
  projects,
  onSubmit,
  onCancel,
}: {
  projects: { id: string; name: string }[];
  onSubmit: (projectId: string, title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (!projectId) {
      return;
    }
    onSubmit(projectId, trimmed);
  }

  return (
    <div
      className={styles.quickForm}
      onClick={(event) => event.stopPropagation()}
    >
      <select
        className={listStyles.quickAddSelect}
        value={projectId}
        onChange={(event) => setProjectId(event.target.value)}
        aria-label="Project for the new task"
      >
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      <input
        className={styles.quickInput}
        value={title}
        autoFocus
        placeholder="Task title…"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
          if (event.key === "Escape") onCancel();
        }}
        aria-label="New task title"
      />
      <div className={styles.quickActions}>
        <button
          type="button"
          className={styles.quickAddBtn}
          onClick={submit}
          disabled={!title.trim() || !projectId}
        >
          Add
        </button>
        <button
          type="button"
          className={styles.quickCancelBtn}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
