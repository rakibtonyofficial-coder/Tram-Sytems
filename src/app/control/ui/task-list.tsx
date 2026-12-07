"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatMinutes } from "@/lib/control/people";
import {
  addSubtaskInline,
  quickAddTaskInline,
  updateTaskInline,
} from "../tasks/inline-actions";
import {
  PRIORITY_META,
  TASK_STATUS_META,
  TASK_STATUS_ORDER,
  statusMeta,
  type TaskPatch,
  type TaskRunningEntry,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewSubtask,
  type TaskViewTask,
} from "@/types/control/task-view";
import type { TaskPriority } from "@/types/control/projects";
import { Avatar, Menu, PriorityFlag, StatusPill, dueLabel, isOverdue, todayStr } from "./task-bits";
import TaskModal from "./task-modal";
import styles from "./task-list.module.css";

/* ============================================================
   Shared optimistic task state — used by the list and both
   boards so a change made anywhere (cell, modal, drag) lands
   in the same store and reverts cleanly on a failed save.
   ============================================================ */

function mergeTaskPatch(task: TaskViewTask, patch: TaskPatch): TaskViewTask {
  const next = { ...task };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.status !== undefined) {
    next.status = patch.status;
    next.completedAt =
      patch.status === "done" ? (task.completedAt ?? new Date().toISOString()) : null;
  }
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.assigned_to !== undefined) next.assignedTo = patch.assigned_to;
  if (patch.due_date !== undefined) next.dueDate = patch.due_date;
  if (patch.start_date !== undefined) next.startDate = patch.start_date;
  if (patch.estimate_minutes !== undefined) {
    next.estimateMinutes = patch.estimate_minutes;
  }
  return next;
}

function mergeSubtaskPatch(
  subtask: TaskViewSubtask,
  patch: TaskPatch
): TaskViewSubtask {
  const next = { ...subtask };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.assigned_to !== undefined) next.assignedTo = patch.assigned_to;
  if (patch.due_date !== undefined) next.dueDate = patch.due_date;
  if (patch.estimate_minutes !== undefined) {
    next.estimateMinutes = patch.estimate_minutes;
  }
  return next;
}

export type TaskState = ReturnType<typeof useTaskState>;

export function useTaskState(initialTasks: TaskViewTask[]) {
  const [tasks, setTasks] = useState(initialTasks);
  const [toast, setToast] = useState<string | null>(null);
  const tasksRef = useRef(tasks);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the revert snapshot current (refs are written in effects,
  // never during render).
  useEffect(() => {
    tasksRef.current = tasks;
  });

  // Server refreshes (other forms on the page, board revalidations)
  // replace the dataset; optimistic state follows. Render-phase
  // adjustment is the React-endorsed way to reset state on a prop
  // change.
  const [seenInitial, setSeenInitial] = useState(initialTasks);
  if (seenInitial !== initialTasks) {
    setSeenInitial(initialTasks);
    setTasks(initialTasks);
  }

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);

  const applyPatch = useCallback(
    async (taskId: string, patch: TaskPatch): Promise<boolean> => {
      const previous = tasksRef.current;
      setTasks((current) =>
        current.map((task) => {
          if (task.id === taskId) return mergeTaskPatch(task, patch);
          if (task.subtasks.some((sub) => sub.id === taskId)) {
            return {
              ...task,
              subtasks: task.subtasks.map((sub) =>
                sub.id === taskId ? mergeSubtaskPatch(sub, patch) : sub
              ),
            };
          }
          return task;
        })
      );
      const result = await updateTaskInline(taskId, patch);
      if (!result.ok) {
        setTasks(previous);
        showToast(result.error);
        return false;
      }
      return true;
    },
    [showToast]
  );

  const applySubtasks = useCallback(
    (taskId: string, subtasks: TaskViewSubtask[]) => {
      setTasks((current) =>
        current.map((task) => (task.id === taskId ? { ...task, subtasks } : task))
      );
    },
    []
  );

  const applyTime = useCallback(
    (
      taskId: string,
      loggedMinutes: number,
      runningEntry: TaskRunningEntry | null
    ) => {
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId ? { ...task, loggedMinutes, runningEntry } : task
        )
      );
    },
    []
  );

  const applyDelete = useCallback((taskId: string) => {
    setTasks((current) =>
      current
        .filter((task) => task.id !== taskId)
        .map((task) => ({
          ...task,
          subtasks: task.subtasks.filter((sub) => sub.id !== taskId),
        }))
    );
  }, []);

  const applyAdd = useCallback((task: TaskViewTask) => {
    setTasks((current) => [...current, task]);
  }, []);

  return {
    tasks,
    setTasks,
    toast,
    showToast,
    applyPatch,
    applySubtasks,
    applyTime,
    applyDelete,
    applyAdd,
  };
}

export function TaskToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className={styles.toast} role="alert">
      {message}
    </div>
  );
}

/* ============================================================
   Row cells
   ============================================================ */

type CellMenu = "status" | "priority" | "assignee" | "due" | "estimate" | null;

function memberNameOf(
  members: TaskViewMember[],
  userId: string | null
): string {
  if (!userId) return "Unassigned";
  return members.find((member) => member.id === userId)?.name ?? "Team member";
}

function StatusMenuItems({
  current,
  onPick,
}: {
  current: string;
  onPick: (status: TaskStatusValue) => void;
}) {
  return (
    <>
      <p className={styles.menuLabel}>Status</p>
      {TASK_STATUS_META.map((meta) => (
        <button
          key={meta.value}
          type="button"
          className={`${styles.menuItem} ${current === meta.value ? styles.menuItemCurrent : ""}`}
          onClick={() => onPick(meta.value)}
        >
          <span className={styles.pillDot} style={{ background: meta.color }} />
          {meta.label}
          {current === meta.value && <span className={styles.menuCheck}>✓</span>}
        </button>
      ))}
    </>
  );
}

function PriorityMenuItems({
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

function TaskRow({
  task,
  members,
  showProject,
  expanded,
  onToggleExpand,
  onOpen,
  applyPatch,
}: {
  task: TaskViewTask;
  members: TaskViewMember[];
  showProject: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onOpen: () => void;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
}) {
  const [menu, setMenu] = useState<CellMenu>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [estimateDraft, setEstimateDraft] = useState("");
  const today = todayStr();
  const done = task.status === "done";
  const overdue = isOverdue(task.dueDate, task.status, today);
  const subtaskDone = task.subtasks.filter((s) => s.status === "done").length;

  async function commitTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === task.title) {
      setTitleDraft(task.title);
      return;
    }
    const ok = await applyPatch(task.id, { title: trimmed });
    if (!ok) setTitleDraft(task.title);
  }

  return (
    <div className={`${styles.row} ${done ? styles.rowDone : ""} ${showProject ? styles.withProject : ""}`}>
      <button
        type="button"
        className={`${styles.check} ${done ? styles.checkDone : ""}`}
        onClick={() =>
          void applyPatch(task.id, { status: done ? "todo" : "done" })
        }
        aria-label={done ? "Reopen task" : "Complete task"}
      >
        ✓
      </button>

      <div className={styles.titleCell}>
        {editingTitle ? (
          <input
            className={styles.titleInput}
            value={titleDraft}
            autoFocus
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => void commitTitle()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                (event.target as HTMLInputElement).blur();
              }
              if (event.key === "Escape") {
                setTitleDraft(task.title);
                setEditingTitle(false);
              }
            }}
            aria-label="Task title"
          />
        ) : (
          <span
            className={styles.titleText}
            onClick={() => {
              setTitleDraft(task.title);
              setEditingTitle(true);
            }}
            onDoubleClick={onOpen}
            title={task.title}
          >
            {task.title}
          </span>
        )}
      </div>

      {showProject && (
        <Link
          href={`/control/projects/${task.projectId}`}
          className={styles.projectCell}
          title={task.projectName ?? undefined}
        >
          {task.projectName ?? "—"}
        </Link>
      )}

      <span>
        <button
          type="button"
          className={styles.subChip}
          onClick={onToggleExpand}
          aria-expanded={expanded}
          title={task.subtasks.length > 0 ? "Toggle subtasks" : "Add a subtask"}
        >
          <span
            className={`${styles.subChevron} ${expanded ? styles.subChevronOpen : ""}`}
          >
            ▶
          </span>
          {task.subtasks.length > 0
            ? `${subtaskDone}/${task.subtasks.length}`
            : "+ Sub"}
        </button>
      </span>

      <span className={styles.menuWrap}>
        <StatusPill
          status={task.status}
          onClick={() => setMenu(menu === "status" ? null : "status")}
        />
        <Menu open={menu === "status"} onClose={() => setMenu(null)}>
          <StatusMenuItems
            current={task.status}
            onPick={(status) => {
              setMenu(null);
              void applyPatch(task.id, { status });
            }}
          />
        </Menu>
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={styles.flagBtn}
          onClick={() => setMenu(menu === "priority" ? null : "priority")}
          aria-label={`Priority ${task.priority}`}
          title={`Priority: ${task.priority}`}
        >
          <PriorityFlag priority={task.priority} size={16} />
        </button>
        <Menu open={menu === "priority"} onClose={() => setMenu(null)}>
          <PriorityMenuItems
            current={task.priority}
            onPick={(priority) => {
              setMenu(null);
              void applyPatch(task.id, { priority });
            }}
          />
        </Menu>
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={styles.avatarBtn}
          onClick={() => setMenu(menu === "assignee" ? null : "assignee")}
          aria-label={`Assignee: ${memberNameOf(members, task.assignedTo)}`}
          title={memberNameOf(members, task.assignedTo)}
        >
          {task.assignedTo ? (
            <Avatar
              userId={task.assignedTo}
              name={memberNameOf(members, task.assignedTo)}
              size={24}
            />
          ) : (
            <span className={styles.avatarEmpty}>?</span>
          )}
        </button>
        <Menu open={menu === "assignee"} onClose={() => setMenu(null)}>
          <p className={styles.menuLabel}>Assign to</p>
          <button
            type="button"
            className={`${styles.menuItem} ${!task.assignedTo ? styles.menuItemCurrent : ""}`}
            onClick={() => {
              setMenu(null);
              void applyPatch(task.id, { assigned_to: null });
            }}
          >
            <span className={styles.avatarEmpty}>?</span>
            Unassigned
            {!task.assignedTo && <span className={styles.menuCheck}>✓</span>}
          </button>
          {members.map((member) => (
            <button
              key={member.id}
              type="button"
              className={`${styles.menuItem} ${task.assignedTo === member.id ? styles.menuItemCurrent : ""}`}
              onClick={() => {
                setMenu(null);
                void applyPatch(task.id, { assigned_to: member.id });
              }}
            >
              <Avatar userId={member.id} name={member.name} size={20} />
              {member.name}
              {task.assignedTo === member.id && (
                <span className={styles.menuCheck}>✓</span>
              )}
            </button>
          ))}
        </Menu>
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.cellBtn} ${!task.dueDate ? styles.cellBtnEmpty : ""}`}
          onClick={() => setMenu(menu === "due" ? null : "due")}
        >
          {task.dueDate ? (
            <span
              className={`${styles.mono} ${overdue ? styles.dueOverdue : task.dueDate === today ? styles.dueToday : ""}`}
            >
              {dueLabel(task.dueDate, today)}
            </span>
          ) : (
            "Set date"
          )}
        </button>
        <Menu open={menu === "due"} onClose={() => setMenu(null)} align="right">
          <div className={styles.menuPad}>
            <input
              type="date"
              className={styles.menuInput}
              value={task.dueDate ?? ""}
              onChange={(event) => {
                setMenu(null);
                void applyPatch(task.id, {
                  due_date: event.target.value || null,
                });
              }}
            />
            <div className={styles.menuRow}>
              <button
                type="button"
                className={styles.chipBtn}
                onClick={() => {
                  setMenu(null);
                  void applyPatch(task.id, { due_date: today });
                }}
              >
                Today
              </button>
              {task.dueDate && (
                <button
                  type="button"
                  className={styles.chipBtn}
                  onClick={() => {
                    setMenu(null);
                    void applyPatch(task.id, { due_date: null });
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </Menu>
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.cellBtn} ${task.estimateMinutes == null ? styles.cellBtnEmpty : ""}`}
          onClick={() => {
            setEstimateDraft(
              task.estimateMinutes != null ? String(task.estimateMinutes) : ""
            );
            setMenu(menu === "estimate" ? null : "estimate");
          }}
          title="Time estimate"
        >
          {task.estimateMinutes != null && task.estimateMinutes > 0
            ? formatMinutes(task.estimateMinutes)
            : "Estimate"}
        </button>
        <Menu
          open={menu === "estimate"}
          onClose={() => setMenu(null)}
          align="right"
        >
          <div className={styles.menuPad}>
            <input
              type="number"
              min="0"
              step="15"
              className={styles.menuInput}
              placeholder="Minutes"
              value={estimateDraft}
              onChange={(event) => setEstimateDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  const parsed = Number.parseInt(estimateDraft, 10);
                  setMenu(null);
                  void applyPatch(task.id, {
                    estimate_minutes:
                      Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                  });
                }
              }}
            />
            <div className={styles.menuRow}>
              {[30, 60, 120, 240, 480].map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={styles.chipBtn}
                  onClick={() => {
                    setMenu(null);
                    void applyPatch(task.id, { estimate_minutes: minutes });
                  }}
                >
                  {formatMinutes(minutes)}
                </button>
              ))}
              {task.estimateMinutes != null && (
                <button
                  type="button"
                  className={styles.chipBtn}
                  onClick={() => {
                    setMenu(null);
                    void applyPatch(task.id, { estimate_minutes: null });
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </Menu>
      </span>

      <button
        type="button"
        className={styles.openBtn}
        onClick={onOpen}
        aria-label={`Open ${task.title}`}
        title="Open task details"
      >
        ›
      </button>
    </div>
  );
}

function SubtaskRow({
  subtask,
  members,
  showProject,
  applyPatch,
}: {
  subtask: TaskViewSubtask;
  members: TaskViewMember[];
  showProject: boolean;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
}) {
  const today = todayStr();
  const done = subtask.status === "done";
  const overdue = isOverdue(subtask.dueDate, subtask.status, today);
  return (
    <div
      className={`${styles.row} ${styles.subRow} ${done ? styles.rowDone : ""} ${showProject ? styles.withProject : ""}`}
    >
      <button
        type="button"
        className={`${styles.check} ${done ? styles.checkDone : ""}`}
        onClick={() =>
          void applyPatch(subtask.id, { status: done ? "todo" : "done" })
        }
        aria-label={done ? "Reopen subtask" : "Complete subtask"}
      >
        ✓
      </button>
      <div className={styles.titleCell}>
        <span className={styles.titleText} style={{ cursor: "default" }}>
          {subtask.title}
        </span>
      </div>
      {showProject && <span />}
      <span />
      <span>
        <StatusPill status={subtask.status} />
      </span>
      <span style={{ display: "inline-flex", paddingLeft: 4 }}>
        <PriorityFlag priority={subtask.priority} size={14} />
      </span>
      <span>
        {subtask.assignedTo ? (
          <Avatar
            userId={subtask.assignedTo}
            name={memberNameOf(members, subtask.assignedTo)}
            size={22}
          />
        ) : null}
      </span>
      <span
        className={`${styles.mono} ${overdue ? styles.dueOverdue : ""}`}
        style={{ fontSize: 12, color: overdue ? undefined : "var(--tc-muted)" }}
      >
        {subtask.dueDate ? dueLabel(subtask.dueDate, today) : ""}
      </span>
      <span style={{ fontSize: 12, color: "var(--tc-muted)" }}>
        {subtask.estimateMinutes != null && subtask.estimateMinutes > 0
          ? formatMinutes(subtask.estimateMinutes)
          : ""}
      </span>
      <span />
    </div>
  );
}

function QuickAddRow({
  status,
  fixedProjectId,
  projects,
  onAdded,
  onError,
  subtaskOf,
  applySubtasks,
  parentTask,
}: {
  status: TaskStatusValue;
  fixedProjectId?: string;
  projects?: { id: string; name: string }[];
  onAdded?: (task: TaskViewTask) => void;
  onError: (message: string) => void;
  subtaskOf?: string;
  applySubtasks?: (taskId: string, subtasks: TaskViewSubtask[]) => void;
  parentTask?: TaskViewTask;
}) {
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(
    fixedProjectId ?? projects?.[0]?.id ?? ""
  );
  const [busy, setBusy] = useState(false);

  async function submit() {
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    if (subtaskOf && parentTask && applySubtasks) {
      setBusy(true);
      const result = await addSubtaskInline(subtaskOf, trimmed);
      setBusy(false);
      if (result.ok) {
        applySubtasks(parentTask.id, [...parentTask.subtasks, result.subtask]);
        setTitle("");
      } else {
        onError(result.error);
      }
      return;
    }
    const targetProject = fixedProjectId ?? projectId;
    if (!targetProject) {
      onError("Pick a project for the new task first.");
      return;
    }
    setBusy(true);
    const result = await quickAddTaskInline(targetProject, trimmed, status, {
      assignToMe: !fixedProjectId,
    });
    setBusy(false);
    if (result.ok) {
      onAdded?.(result.task);
      setTitle("");
    } else {
      onError(result.error);
    }
  }

  return (
    <div className={`${styles.quickAdd} ${subtaskOf ? styles.subAdd : ""}`}>
      <span className={styles.quickAddPlus}>+</span>
      {!fixedProjectId && !subtaskOf && projects && projects.length > 0 && (
        <select
          className={styles.quickAddSelect}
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
      )}
      <input
        className={styles.quickAddInput}
        value={title}
        placeholder={subtaskOf ? "Add a subtask…" : "Add task…"}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
        }}
        aria-label={subtaskOf ? "New subtask title" : "New task title"}
      />
    </div>
  );
}

/* ============================================================
   The list itself
   ============================================================ */

export type TaskListProps = {
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
  /** Project variant: quick-adds land in this project, no project column. */
  fixedProjectId?: string;
  /** My Work variant: project column + quick-add project picker. */
  projects?: { id: string; name: string }[];
};

export type TaskListViewProps = {
  state: TaskState;
  members: TaskViewMember[];
  currentUserId: string;
  fixedProjectId?: string;
  projects?: { id: string; name: string }[];
  modalTaskId: string | null;
  onModalChange: (taskId: string | null) => void;
  /** Set false when the caller renders the modal itself (shared state). */
  showModal?: boolean;
};

/**
 * The list rendering, driven by an external task state so the
 * project page can share one store between List and Board views.
 */
export function TaskListView({
  state,
  members,
  currentUserId,
  fixedProjectId,
  projects,
  modalTaskId,
  onModalChange,
  showModal = true,
}: TaskListViewProps) {
  const { tasks, applyPatch } = state;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const showProject = !fixedProjectId;
  const setModalTaskId = onModalChange;
  const modalTask = modalTaskId
    ? (tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  function toggleGroup(status: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  function toggleExpand(taskId: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  return (
    <>
      <div className={styles.list}>
        <div className={styles.listScroll}>
          <div className={styles.listInner}>
            <div
              className={`${styles.colHead} ${showProject ? styles.withProject : ""}`}
              aria-hidden="true"
            >
              <span />
              <span>Task</span>
              {showProject && <span>Project</span>}
              <span>Subtasks</span>
              <span>Status</span>
              <span />
              <span />
              <span>Due date</span>
              <span>Estimate</span>
              <span />
            </div>

            {TASK_STATUS_ORDER.map((status) => {
              const groupTasks = tasks.filter((task) => task.status === status);
              if (groupTasks.length === 0 && status !== "todo") return null;
              const meta = statusMeta(status);
              const isCollapsed = collapsed.has(status);
              return (
                <div key={status} className={styles.group}>
                  <button
                    type="button"
                    className={styles.groupHead}
                    onClick={() => toggleGroup(status)}
                    aria-expanded={!isCollapsed}
                  >
                    <span
                      className={`${styles.groupChevron} ${isCollapsed ? styles.groupChevronClosed : ""}`}
                    >
                      ▼
                    </span>
                    <span
                      className={styles.groupDot}
                      style={{ background: meta.color }}
                    />
                    <span className={styles.groupLabel}>{meta.label}</span>
                    <span className={styles.groupCount}>
                      {groupTasks.length}
                    </span>
                  </button>
                  {!isCollapsed && (
                    <div>
                      {groupTasks.map((task) => {
                        const isExpanded = expanded.has(task.id);
                        return (
                          <div key={task.id}>
                            <TaskRow
                              task={task}
                              members={members}
                              showProject={showProject}
                              expanded={isExpanded}
                              onToggleExpand={() => toggleExpand(task.id)}
                              onOpen={() => setModalTaskId(task.id)}
                              applyPatch={applyPatch}
                            />
                            {isExpanded && (
                              <>
                                {task.subtasks.map((subtask) => (
                                  <SubtaskRow
                                    key={subtask.id}
                                    subtask={subtask}
                                    members={members}
                                    showProject={showProject}
                                    applyPatch={applyPatch}
                                  />
                                ))}
                                <QuickAddRow
                                  status={status}
                                  subtaskOf={task.id}
                                  parentTask={task}
                                  applySubtasks={state.applySubtasks}
                                  onError={state.showToast}
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                      <QuickAddRow
                        status={status}
                        fixedProjectId={fixedProjectId}
                        projects={projects}
                        onAdded={state.applyAdd}
                        onError={state.showToast}
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {tasks.length === 0 && (
              <p
                style={{
                  padding: "18px 16px",
                  color: "var(--tc-muted)",
                  fontSize: 13,
                  margin: 0,
                }}
              >
                No tasks yet — use the “Add task…” row above to create the
                first one.
              </p>
            )}
          </div>
        </div>
      </div>

      {showModal && modalTask && (
        <TaskModal
          task={modalTask}
          members={members}
          currentUserId={currentUserId}
          onClose={() => setModalTaskId(null)}
          applyPatch={state.applyPatch}
          applySubtasks={state.applySubtasks}
          applyTime={state.applyTime}
          applyDelete={state.applyDelete}
          onError={state.showToast}
        />
      )}
      <TaskToast message={state.toast} />
    </>
  );
}

/** Standalone list with its own state + modal (My Work). */
export default function TaskList({
  initialTasks,
  members,
  currentUserId,
  fixedProjectId,
  projects,
}: TaskListProps) {
  const state = useTaskState(initialTasks);
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  return (
    <TaskListView
      state={state}
      members={members}
      currentUserId={currentUserId}
      fixedProjectId={fixedProjectId}
      projects={projects}
      modalTaskId={modalTaskId}
      onModalChange={setModalTaskId}
    />
  );
}
