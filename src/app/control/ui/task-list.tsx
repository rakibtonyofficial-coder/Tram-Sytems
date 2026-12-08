"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { formatMinutes } from "@/lib/control/people";
import {
  addSubtaskInline,
  deleteTaskInline,
  getTaskFieldConfigInline,
  quickAddTaskInline,
  updateTaskInline,
} from "../tasks/inline-actions";
import {
  type TaskPatch,
  type TaskRunningEntry,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewSubtask,
  type TaskViewTask,
  type TaskCustomFieldDefinition,
} from "@/types/control/task-view";
import {
  AssigneePickerMenu,
  Avatar,
  BlockedBadge,
  DatePickerMenu,
  EstimatePickerMenu,
  Menu,
  PriorityFlag,
  PriorityPickerMenu,
  StatusPickerMenu,
  StatusPill,
  dueLabel,
  isOverdue,
  useToday,
} from "./task-bits";
import TaskModal from "./task-modal";
import {
  TaskToolbar,
  createTaskViewControls,
  filterTaskList,
  groupTaskList,
  hasActiveFilters,
  sortTaskList,
  type TaskGroupBy,
  type TaskScope,
  type TaskViewControls,
} from "./task-toolbar";
import styles from "./task-list.module.css";

/* ============================================================
   Shared optimistic task state — used by the list and both
   boards so a change made anywhere (cell, modal, drag) lands
   in the same store and reverts cleanly on a failed save.
   ============================================================ */

function mergeTaskPatch(task: TaskViewTask, patch: TaskPatch): TaskViewTask {
  const next = { ...task };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.icon !== undefined) next.icon = patch.icon;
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
  if (patch.task_type_id !== undefined) next.taskTypeId = patch.task_type_id;
  if (patch.custom_field_values !== undefined) {
    next.customFieldValues = patch.custom_field_values;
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

let tempIdCounter = 0;

/** Session-unique id for an optimistic (not yet saved) row. The
 *  "temp-" prefix can never collide with a server uuid. */
export function makeTempId(prefix: string): string {
  tempIdCounter += 1;
  return `${prefix}-temp-${tempIdCounter}`;
}

type LocalAdds = { taskIds: Set<string>; subtaskIds: Set<string> };

/**
 * Merge a fresh server snapshot into local state WITHOUT losing
 * rows created this session. A plain replace (the old behaviour)
 * wiped just-created tasks/subtasks: the snapshot that arrives with
 * a server action's response is rendered before the new row is part
 * of it, so the created row only ever materialised on a full reload.
 * Session-created rows the snapshot does not know yet are re-appended
 * (for subtasks, merged into their parent wherever the parent came
 * from); everything else takes the server's canonical version.
 */
function mergeServerSnapshot(
  local: TaskViewTask[],
  incoming: TaskViewTask[],
  localAdds: LocalAdds
): TaskViewTask[] {
  const incomingTaskIds = new Set(incoming.map((task) => task.id));
  const localById = new Map(local.map((task) => [task.id, task]));
  const merged = incoming.map((task) => {
    const localTask = localById.get(task.id);
    if (!localTask) return task;
    const knownSubIds = new Set(task.subtasks.map((sub) => sub.id));
    const extraSubs = localTask.subtasks.filter(
      (sub) => localAdds.subtaskIds.has(sub.id) && !knownSubIds.has(sub.id)
    );
    return extraSubs.length > 0
      ? { ...task, subtasks: [...task.subtasks, ...extraSubs] }
      : task;
  });
  for (const task of local) {
    if (localAdds.taskIds.has(task.id) && !incomingTaskIds.has(task.id)) {
      merged.push(task);
    }
  }
  return merged;
}

export function useTaskState(initialTasks: TaskViewTask[]) {
  const [tasks, setTasks] = useState(initialTasks);
  const [toast, setToast] = useState<string | null>(null);
  const tasksRef = useRef(tasks);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ids of tasks/subtasks created in this session (temp or already
  // confirmed). mergeServerSnapshot uses them to protect local
  // creates from snapshot replacements; entries are only ever added
  // or removed in event handlers, never during render.
  const localAddsRef = useRef<LocalAdds>({
    taskIds: new Set(),
    subtaskIds: new Set(),
  });

  // Keep the revert snapshot current (refs are written in effects,
  // never during render).
  useEffect(() => {
    tasksRef.current = tasks;
  });

  // Server refreshes (other forms on the page, board revalidations)
  // replace the dataset; optimistic state follows. Render-phase
  // adjustment is the React-endorsed way to reset state on a prop
  // change — but the reset MERGES (see mergeServerSnapshot) so a
  // refresh can never wipe a row created moments earlier.
  const [seenInitial, setSeenInitial] = useState(initialTasks);
  if (seenInitial !== initialTasks) {
    setSeenInitial(initialTasks);
    setTasks((current) =>
      mergeServerSnapshot(current, initialTasks, localAddsRef.current)
    );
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

  /** Dependency edges changed (modal / detail page): refresh the
   *  open-blocker count that drives the badge + completion guard. */
  const applyBlockerCount = useCallback((taskId: string, count: number) => {
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId ? { ...task, openBlockerCount: count } : task
      )
    );
  }, []);

  const applyDelete = useCallback((taskId: string) => {
    // A deleted row is no longer a protected local create.
    localAddsRef.current.taskIds.delete(taskId);
    localAddsRef.current.subtaskIds.delete(taskId);
    for (const task of tasksRef.current) {
      if (task.id === taskId) {
        for (const sub of task.subtasks) {
          localAddsRef.current.subtaskIds.delete(sub.id);
        }
      }
    }
    setTasks((current) =>
      current
        .filter((task) => task.id !== taskId)
        .map((task) => ({
          ...task,
          subtasks: task.subtasks.filter((sub) => sub.id !== taskId),
        }))
    );
  }, []);

  /* Optimistic creates: insert a temp row immediately, swap in the
     server-returned row on success, drop the temp row on failure.
     All updates are functional so overlapping creates never lose
     each other to a stale snapshot. */

  const applyOptimisticAdd = useCallback((task: TaskViewTask) => {
    localAddsRef.current.taskIds.add(task.id);
    setTasks((current) => [...current, task]);
  }, []);

  const applyConfirmAdd = useCallback((tempId: string, task: TaskViewTask) => {
    localAddsRef.current.taskIds.delete(tempId);
    localAddsRef.current.taskIds.add(task.id);
    setTasks((current) =>
      current.map((item) => (item.id === tempId ? task : item))
    );
  }, []);

  const applyRollbackAdd = useCallback((tempId: string) => {
    localAddsRef.current.taskIds.delete(tempId);
    setTasks((current) => current.filter((item) => item.id !== tempId));
  }, []);

  const applyAddSubtask = useCallback(
    (taskId: string, subtask: TaskViewSubtask) => {
      localAddsRef.current.subtaskIds.add(subtask.id);
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? { ...task, subtasks: [...task.subtasks, subtask] }
            : task
        )
      );
    },
    []
  );

  const applyConfirmSubtask = useCallback(
    (taskId: string, tempId: string, subtask: TaskViewSubtask) => {
      localAddsRef.current.subtaskIds.delete(tempId);
      localAddsRef.current.subtaskIds.add(subtask.id);
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? {
                ...task,
                subtasks: task.subtasks.map((sub) =>
                  sub.id === tempId ? subtask : sub
                ),
              }
            : task
        )
      );
    },
    []
  );

  const applyRollbackSubtask = useCallback((taskId: string, tempId: string) => {
    localAddsRef.current.subtaskIds.delete(tempId);
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId
          ? {
              ...task,
              subtasks: task.subtasks.filter((sub) => sub.id !== tempId),
            }
          : task
      )
    );
  }, []);

  return {
    tasks,
    setTasks,
    toast,
    showToast,
    applyPatch,
    applySubtasks,
    applyTime,
    applyBlockerCount,
    applyDelete,
    applyOptimisticAdd,
    applyConfirmAdd,
    applyRollbackAdd,
    applyAddSubtask,
    applyConfirmSubtask,
    applyRollbackSubtask,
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

type CellMenu =
  | "status"
  | "priority"
  | "assignee"
  | "due"
  | "estimate"
  | "blockConfirm"
  | null;

function memberNameOf(
  members: TaskViewMember[],
  userId: string | null
): string {
  if (!userId) return "Unassigned";
  return members.find((member) => member.id === userId)?.name ?? "Team member";
}

function TaskRow({
  task,
  members,
  showProject,
  expanded,
  onToggleExpand,
  onOpen,
  applyPatch,
  selected,
  selectionActive,
  onToggleSelect,
  customFields,
  gridStyle,
}: {
  task: TaskViewTask;
  members: TaskViewMember[];
  showProject: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onOpen: () => void;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
  selected: boolean;
  selectionActive: boolean;
  onToggleSelect: () => void;
  customFields: TaskCustomFieldDefinition[];
  gridStyle: CSSProperties;
}) {
  const [menu, setMenu] = useState<CellMenu>(null);
  const today = useToday();
  const done = task.status === "done";
  const overdue = isOverdue(task.dueDate, task.status, today);
  const subtaskDone = task.subtasks.filter((s) => s.status === "done").length;

  // Completing from the round checkbox asks first when blockers are
  // still open (inline confirm popover — never a silent block).
  function handleCheck() {
    if (!done && task.openBlockerCount > 0) {
      setMenu(menu === "blockConfirm" ? null : "blockConfirm");
      return;
    }
    void applyPatch(task.id, { status: done ? "todo" : "done" });
  }

  return (
    <div style={gridStyle} className={`${styles.row} ${done ? styles.rowDone : ""} ${showProject ? styles.withProject : ""} ${selected ? styles.rowSelected : ""} ${selectionActive ? styles.selectionActive : ""}`}>
      <span className={styles.checkCell}>
        <input
          type="checkbox"
          className={styles.selectCheck}
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select ${task.title} for bulk actions`}
        />
        <button
          type="button"
          className={`${styles.check} ${done ? styles.checkDone : ""}`}
          onClick={handleCheck}
          aria-label={done ? "Reopen task" : "Complete task"}
        >
          ✓
        </button>
        <Menu open={menu === "blockConfirm"} onClose={() => setMenu(null)}>
          <div className={styles.menuPad}>
            <p className={styles.menuConfirmText}>
              {task.openBlockerCount} blocker
              {task.openBlockerCount === 1 ? " is" : "s are"} still open —
              complete anyway?
            </p>
            <div className={styles.menuRow}>
              <button
                type="button"
                className={`${styles.chipBtn} ${styles.chipBtnDanger}`}
                onClick={() => {
                  setMenu(null);
                  void applyPatch(task.id, { status: "done" });
                }}
              >
                Complete anyway
              </button>
              <button
                type="button"
                className={styles.chipBtn}
                onClick={() => setMenu(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </Menu>
      </span>

      <div className={styles.titleCell}>
        {task.icon && (
          <span className={styles.rowIcon} aria-hidden="true">
            {task.icon}
          </span>
        )}
        <button
          type="button"
          className={styles.titleText}
          onClick={onOpen}
          title={`Open ${task.title}`}
        >
          {task.title}
        </button>
        <BlockedBadge count={task.openBlockerCount} />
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
          <StatusPickerMenu
            current={task.status}
            openBlockerCount={task.openBlockerCount}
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
          <PriorityPickerMenu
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
          <AssigneePickerMenu
            current={task.assignedTo}
            members={members}
            onPick={(userId) => {
              setMenu(null);
              void applyPatch(task.id, { assigned_to: userId });
            }}
          />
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
          <DatePickerMenu
            label="Due date"
            value={task.dueDate}
            onPick={(date) => {
              setMenu(null);
              void applyPatch(task.id, { due_date: date });
            }}
          />
        </Menu>
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.cellBtn} ${task.estimateMinutes == null ? styles.cellBtnEmpty : ""}`}
          onClick={() => setMenu(menu === "estimate" ? null : "estimate")}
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
          <EstimatePickerMenu
            current={task.estimateMinutes}
            onCommit={(minutes) => {
              setMenu(null);
              void applyPatch(task.id, { estimate_minutes: minutes });
            }}
          />
        </Menu>
      </span>

      {customFields.map((field) => (
        <CustomFieldCell key={field.id} field={field} task={task} applyPatch={applyPatch} />
      ))}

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

function CustomFieldCell({ field, task, applyPatch }: {
  field: TaskCustomFieldDefinition;
  task: TaskViewTask;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
}) {
  const value = task.customFieldValues[field.id] ?? null;
  const [draft, setDraft] = useState<{ source: typeof value; value: string } | null>(null);
  const visibleDraft = draft && Object.is(draft.source, value)
    ? draft.value
    : value == null ? "" : String(value);
  const save = (next: string | number | boolean | null) => {
    void applyPatch(task.id, { custom_field_values: { ...task.customFieldValues, [field.id]: next } });
  };
  if (field.fieldType === "checkbox") return <span className={styles.customFieldCell}><input aria-label={field.name} type="checkbox" checked={value === true} onChange={(event) => save(event.target.checked)} /></span>;
  if (field.fieldType === "dropdown") return <span className={styles.customFieldCell}><select aria-label={field.name} value={typeof value === "string" ? value : ""} onChange={(event) => save(event.target.value || null)}><option value="">—</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select></span>;
  return <span className={styles.customFieldCell}><input aria-label={field.name} type={field.fieldType === "number" ? "number" : field.fieldType === "date" ? "date" : field.fieldType === "url" ? "url" : field.fieldType === "email" ? "email" : field.fieldType === "phone" ? "tel" : "text"} value={visibleDraft} placeholder="—" onChange={(event) => setDraft({ source: value, value: event.target.value })} onBlur={() => save(visibleDraft === "" ? null : field.fieldType === "number" ? Number(visibleDraft) : visibleDraft)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></span>;
}

/**
 * Expanded subtask rows get the same inline treatment as parent
 * rows: click-to-edit title, status pill menu, priority flag menu,
 * assignee picker and due-date popover — all routed through the
 * shared store's applyPatch (which already handles subtask ids).
 */
function SubtaskRow({
  subtask,
  members,
  showProject,
  applyPatch,
  gridStyle,
  customColumnCount,
}: {
  subtask: TaskViewSubtask;
  members: TaskViewMember[];
  showProject: boolean;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
  gridStyle: CSSProperties;
  customColumnCount: number;
}) {
  const [menu, setMenu] = useState<CellMenu>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(subtask.title);
  const today = useToday();
  const done = subtask.status === "done";
  const overdue = isOverdue(subtask.dueDate, subtask.status, today);

  async function commitTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === subtask.title) {
      setTitleDraft(subtask.title);
      return;
    }
    const ok = await applyPatch(subtask.id, { title: trimmed });
    if (!ok) setTitleDraft(subtask.title);
  }

  return (
    <div
      style={gridStyle}
      className={`${styles.row} ${styles.subRow} ${done ? styles.rowDone : ""} ${showProject ? styles.withProject : ""}`}
    >
      <span className={styles.checkCell}>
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
      </span>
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
                setTitleDraft(subtask.title);
                setEditingTitle(false);
              }
            }}
            aria-label="Subtask title"
          />
        ) : (
          <span
            className={styles.titleText}
            onClick={() => {
              setTitleDraft(subtask.title);
              setEditingTitle(true);
            }}
            title={subtask.title}
          >
            {subtask.title}
          </span>
        )}
      </div>
      {showProject && <span />}
      <span />
      <span className={styles.menuWrap}>
        <StatusPill
          status={subtask.status}
          onClick={() => setMenu(menu === "status" ? null : "status")}
        />
        <Menu open={menu === "status"} onClose={() => setMenu(null)}>
          <StatusPickerMenu
            current={subtask.status}
            onPick={(status) => {
              setMenu(null);
              void applyPatch(subtask.id, { status });
            }}
          />
        </Menu>
      </span>
      <span className={styles.menuWrap}>
        <button
          type="button"
          className={styles.flagBtn}
          onClick={() => setMenu(menu === "priority" ? null : "priority")}
          aria-label={`Priority ${subtask.priority}`}
          title={`Priority: ${subtask.priority}`}
        >
          <PriorityFlag priority={subtask.priority} size={14} />
        </button>
        <Menu open={menu === "priority"} onClose={() => setMenu(null)}>
          <PriorityPickerMenu
            current={subtask.priority}
            onPick={(priority) => {
              setMenu(null);
              void applyPatch(subtask.id, { priority });
            }}
          />
        </Menu>
      </span>
      <span className={styles.menuWrap}>
        <button
          type="button"
          className={styles.avatarBtn}
          onClick={() => setMenu(menu === "assignee" ? null : "assignee")}
          aria-label={`Assignee: ${memberNameOf(members, subtask.assignedTo)}`}
          title={memberNameOf(members, subtask.assignedTo)}
        >
          {subtask.assignedTo ? (
            <Avatar
              userId={subtask.assignedTo}
              name={memberNameOf(members, subtask.assignedTo)}
              size={22}
            />
          ) : (
            <span className={styles.avatarEmpty}>?</span>
          )}
        </button>
        <Menu open={menu === "assignee"} onClose={() => setMenu(null)}>
          <AssigneePickerMenu
            current={subtask.assignedTo}
            members={members}
            onPick={(userId) => {
              setMenu(null);
              void applyPatch(subtask.id, { assigned_to: userId });
            }}
          />
        </Menu>
      </span>
      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.cellBtn} ${!subtask.dueDate ? styles.cellBtnEmpty : ""}`}
          onClick={() => setMenu(menu === "due" ? null : "due")}
        >
          {subtask.dueDate ? (
            <span
              className={`${styles.mono} ${overdue ? styles.dueOverdue : subtask.dueDate === today ? styles.dueToday : ""}`}
            >
              {dueLabel(subtask.dueDate, today)}
            </span>
          ) : (
            "Set date"
          )}
        </button>
        <Menu open={menu === "due"} onClose={() => setMenu(null)} align="right">
          <DatePickerMenu
            label="Due date"
            value={subtask.dueDate}
            onPick={(date) => {
              setMenu(null);
              void applyPatch(subtask.id, { due_date: date });
            }}
          />
        </Menu>
      </span>
      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.cellBtn} ${subtask.estimateMinutes == null ? styles.cellBtnEmpty : ""}`}
          onClick={() => setMenu(menu === "estimate" ? null : "estimate")}
          title="Time estimate"
        >
          {subtask.estimateMinutes != null && subtask.estimateMinutes > 0
            ? formatMinutes(subtask.estimateMinutes)
            : "Estimate"}
        </button>
        <Menu
          open={menu === "estimate"}
          onClose={() => setMenu(null)}
          align="right"
        >
          <EstimatePickerMenu
            current={subtask.estimateMinutes}
            onCommit={(minutes) => {
              setMenu(null);
              void applyPatch(subtask.id, { estimate_minutes: minutes });
            }}
          />
        </Menu>
      </span>
      {Array.from({ length: customColumnCount }, (_, index) => <span key={index} />)}
      <span />
    </div>
  );
}

function QuickAddRow({
  status,
  fixedProjectId,
  projects,
  currentUserId,
  state,
  subtaskOf,
}: {
  status: TaskStatusValue;
  fixedProjectId?: string;
  projects?: { id: string; name: string }[];
  currentUserId: string;
  state: TaskState;
  subtaskOf?: string;
}) {
  const [title, setTitle] = useState("");
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [projectId, setProjectId] = useState(
    fixedProjectId ?? projects?.[0]?.id ?? ""
  );
  const onError = state.showToast;

  // Creates are optimistic, exactly like updates: the temp row lands
  // in the store and the input clears the moment Enter is pressed;
  // the server-returned row then replaces the temp row, or the temp
  // row is rolled back (and the typed text restored) on failure.
  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;

    if (subtaskOf) {
      const tempId = makeTempId("subtask");
      const temp: TaskViewSubtask = {
        id: tempId,
        parentId: subtaskOf,
        title: trimmed,
        status: "todo",
        priority: "medium",
        assignedTo: null,
        dueDate: null,
        estimateMinutes: null,
        createdAt: new Date().toISOString(),
      };
      state.applyAddSubtask(subtaskOf, temp);
      setTitle("");
      void (async () => {
        try {
          const result = await addSubtaskInline(subtaskOf, trimmed);
          if (result.ok) {
            state.applyConfirmSubtask(subtaskOf, tempId, result.subtask);
          } else {
            state.applyRollbackSubtask(subtaskOf, tempId);
            setTitle(trimmed);
            onError(result.error);
          }
        } catch {
          state.applyRollbackSubtask(subtaskOf, tempId);
          setTitle(trimmed);
          onError("Could not save. Your change was undone.");
        }
      })();
      return;
    }

    const targetProject = fixedProjectId ?? projectId;
    if (!targetProject) {
      onError("Pick a project for the new task first.");
      return;
    }
    const assignToMe = !fixedProjectId;
    const tempId = makeTempId("task");
    const now = new Date().toISOString();
    const temp: TaskViewTask = {
      id: tempId,
      projectId: targetProject,
      projectName:
        projects?.find((project) => project.id === targetProject)?.name ??
        null,
      taskTypeId: null,
      customFieldValues: {},
      icon: null,
      blocks: [],
      title: trimmed,
      description: null,
      status,
      priority: "medium",
      assignedTo: assignToMe ? currentUserId : null,
      createdBy: currentUserId,
      startDate: null,
      dueDate: null,
      estimateMinutes: null,
      position: 0,
      createdAt: now,
      updatedAt: now,
      completedAt: status === "done" ? now : null,
      openBlockerCount: 0,
      loggedMinutes: 0,
      runningEntry: null,
      subtasks: [],
    };
    state.applyOptimisticAdd(temp);
    setTitle("");
    void (async () => {
      try {
        const result = await quickAddTaskInline(targetProject, trimmed, status, {
          assignToMe,
        });
        if (result.ok) {
          state.applyConfirmAdd(tempId, result.task);
        } else {
          state.applyRollbackAdd(tempId);
          setTitle(trimmed);
          onError(result.error);
        }
      } catch {
        state.applyRollbackAdd(tempId);
        setTitle(trimmed);
        onError("Could not save. Your change was undone.");
      }
    })();
  }

  return (
    <div className={`${styles.quickAdd} ${subtaskOf ? styles.subAdd : ""}`}>
      <button type="button" className={styles.quickAddPlus} aria-label={subtaskOf ? "Add subtask" : "Add task"} title={subtaskOf ? "Add subtask" : "Add task"} onClick={() => titleInputRef.current?.focus()}>+</button>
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
        ref={titleInputRef}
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
  /** Toolbar grouping choices (default: status only). */
  groupByOptions?: TaskGroupBy[];
  /** My Work scope tabs (Assigned to me / Created by me / All). */
  showScope?: boolean;
  defaultGroupBy?: TaskGroupBy;
  defaultScope?: TaskScope;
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
  /** Controlled view controls (toolbar). When omitted the list
   *  manages its own, seeded from defaultGroupBy. */
  controls?: TaskViewControls;
  onControlsChange?: (next: TaskViewControls) => void;
  groupByOptions?: TaskGroupBy[];
  showScope?: boolean;
  defaultGroupBy?: TaskGroupBy;
  defaultScope?: TaskScope;
  /** Hide the toolbar (e.g. when the caller renders its own). */
  hideToolbar?: boolean;
};

/**
 * The list rendering, driven by an external task state so the
 * project page can share one store between List and Board views.
 * The toolbar (search / filters / grouping / sorting / scope)
 * derives the visible sections entirely client-side from the
 * store; selection + the floating bulk bar live here too.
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
  controls: controlsProp,
  onControlsChange,
  groupByOptions = ["status"],
  showScope = false,
  defaultGroupBy = "status",
  defaultScope = "all",
  hideToolbar = false,
}: TaskListViewProps) {
  const { tasks, applyPatch } = state;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [internalControls, setInternalControls] = useState<TaskViewControls>(
    () => createTaskViewControls({ groupBy: defaultGroupBy, scope: defaultScope })
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMenu, setBulkMenu] = useState<
    "status" | "assignee" | "due" | null
  >(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [customFields, setCustomFields] = useState<TaskCustomFieldDefinition[]>([]);
  const [visibleFieldIds, setVisibleFieldIds] = useState<string[]>([]);
  const [fieldMenuOpen, setFieldMenuOpen] = useState(false);
  const fieldStorageKey = `tram-task-columns-v1:${fixedProjectId ?? "workspace"}`;

  useEffect(() => {
    let active = true;
    void getTaskFieldConfigInline().then((result) => {
      if (!active || !result.ok) return;
      setCustomFields(result.customFields);
      try {
        const stored = window.localStorage.getItem(fieldStorageKey);
        if (stored) setVisibleFieldIds(JSON.parse(stored).filter((id: unknown) => typeof id === "string"));
      } catch { /* Ignore stale browser preferences. */ }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [fieldStorageKey]);

  function toggleCustomField(fieldId: string) {
    setVisibleFieldIds((current) => {
      const next = current.includes(fieldId) ? current.filter((id) => id !== fieldId) : [...current, fieldId];
      window.localStorage.setItem(fieldStorageKey, JSON.stringify(next));
      return next;
    });
  }

  const controls = controlsProp ?? internalControls;
  const setControls = (next: TaskViewControls) => {
    if (onControlsChange) onControlsChange(next);
    else setInternalControls(next);
  };

  const showProject = !fixedProjectId;
  const visibleFields = visibleFieldIds.map((id) => customFields.find((field) => field.id === id)).filter((field): field is TaskCustomFieldDefinition => Boolean(field));
  const gridStyle: CSSProperties = { gridTemplateColumns: `${showProject ? "34px minmax(200px,1fr) minmax(110px,170px) 84px 132px 36px 36px 112px 84px" : "34px minmax(200px,1fr) 84px 132px 36px 36px 112px 84px"} repeat(${visibleFields.length}, minmax(120px, 160px)) 30px` };
  const setModalTaskId = onModalChange;
  const modalTask = modalTaskId
    ? (tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  const today = useToday();
  const visibleTasks = filterTaskList(tasks, controls, currentUserId, today);
  const groups = groupTaskList(visibleTasks, controls.groupBy, members).map(
    (group) => ({ ...group, tasks: sortTaskList(group.tasks, controls.sortBy) })
  );
  const filtersActive = hasActiveFilters(controls);
  // Quick-add belongs to the plain status grouping; while searching
  // or filtering it hides, so a created row can never "vanish" into
  // a filter it does not match.
  const showQuickAdd = controls.groupBy === "status" && !filtersActive;

  const selectedTasks = tasks.filter((task) => selectedIds.has(task.id));
  const selectionActive = selectedTasks.length > 0;

  function toggleGroup(key: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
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

  function toggleSelect(taskId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
    setConfirmBulkDelete(false);
  }

  function toggleSelectGroup(groupTaskIds: string[], select: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of groupTaskIds) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function bulkPatch(patch: TaskPatch) {
    const targets = selectedTasks;
    if (targets.length === 0) return;
    let failed = 0;
    // Sequential on purpose: applyPatch reverts from a state snapshot
    // on failure, so parallel patches could clobber each other's
    // optimistic updates. One at a time keeps every revert honest.
    for (const task of targets) {
      const ok = await applyPatch(task.id, patch);
      if (!ok) failed += 1;
    }
    if (failed > 0) {
      state.showToast(
        `${failed} of ${targets.length} changes could not be saved.`
      );
    }
  }

  async function bulkDelete() {
    if (!confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }
    const targets = selectedTasks;
    let failed = 0;
    for (const task of targets) {
      const result = await deleteTaskInline(task.id);
      if (result.ok) state.applyDelete(task.id);
      else failed += 1;
    }
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
    if (failed > 0) {
      state.showToast(`${failed} task(s) could not be deleted.`);
    }
  }

  return (
    <>
      {!hideToolbar && (
        <TaskToolbar
          controls={controls}
          onChange={setControls}
          members={members}
          groupByOptions={groupByOptions}
          showScope={showScope}
        />
      )}
      <div className={styles.list}>
        <div className={styles.listScroll}>
          <div className={styles.listInner}>
            <div
              className={`${styles.colHead} ${showProject ? styles.withProject : ""}`}
              style={gridStyle}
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
              {visibleFields.map((field) => <span key={field.id} title={field.name}>{field.name}</span>)}
              <span className={styles.columnMenuWrap}>
                <button type="button" className={styles.addColumnButton} aria-label="Add a custom field column" title="Customize columns" onClick={() => setFieldMenuOpen((open) => !open)}>+</button>
                {fieldMenuOpen && <div className={styles.columnMenu} role="dialog" aria-label="Customize task columns">
                  <strong>Custom fields</strong>
                  {customFields.length === 0 ? <p>No fields yet</p> : customFields.map((field) => <label key={field.id}><input type="checkbox" checked={visibleFieldIds.includes(field.id)} onChange={() => toggleCustomField(field.id)} />{field.name}</label>)}
                  <Link href="/control/tasks/fields">Manage fields</Link>
                </div>}
              </span>
            </div>

            {groups.map((group) => {
              // In status grouping the empty To do section stays (it
              // carries the quick-add); other empty sections hide.
              if (
                group.tasks.length === 0 &&
                !(controls.groupBy === "status" && group.key === "todo")
              ) {
                return null;
              }
              const isCollapsed = collapsed.has(group.key);
              const groupIds = group.tasks.map((task) => task.id);
              const allSelected =
                groupIds.length > 0 &&
                groupIds.every((id) => selectedIds.has(id));
              return (
                <div key={group.key} className={styles.group}>
                  <div className={styles.groupHead}>
                    <button
                      type="button"
                      className={styles.groupToggle}
                      onClick={() => toggleGroup(group.key)}
                      aria-expanded={!isCollapsed}
                    >
                      <span
                        className={`${styles.groupChevron} ${isCollapsed ? styles.groupChevronClosed : ""}`}
                      >
                        ▼
                      </span>
                      {controls.groupBy === "assignee" &&
                      group.memberId ? (
                        <Avatar
                          userId={group.memberId}
                          name={group.label}
                          size={20}
                        />
                      ) : controls.groupBy === "priority" ? (
                        <PriorityFlag priority={group.key} size={14} />
                      ) : group.color ? (
                        <span
                          className={styles.groupDot}
                          style={{ background: group.color }}
                        />
                      ) : null}
                      <span className={styles.groupLabel}>{group.label}</span>
                      <span className={styles.groupCount}>
                        {group.tasks.length}
                      </span>
                    </button>
                    {groupIds.length > 0 && (
                      <input
                        type="checkbox"
                        className={styles.groupSelect}
                        checked={allSelected}
                        onChange={(event) =>
                          toggleSelectGroup(groupIds, event.target.checked)
                        }
                        aria-label={`Select all visible tasks in ${group.label}`}
                        title="Select all in this group"
                      />
                    )}
                  </div>
                  {!isCollapsed && (
                    <div>
                      {group.tasks.map((task) => {
                        const isExpanded = expanded.has(task.id);
                        return (
                          <div key={task.id}>
                            <TaskRow
                              task={task}
                              customFields={visibleFields}
                              gridStyle={gridStyle}
                              members={members}
                              showProject={showProject}
                              expanded={isExpanded}
                              onToggleExpand={() => toggleExpand(task.id)}
                              onOpen={() => setModalTaskId(task.id)}
                              applyPatch={applyPatch}
                              selected={selectedIds.has(task.id)}
                              selectionActive={selectionActive}
                              onToggleSelect={() => toggleSelect(task.id)}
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
                                    gridStyle={gridStyle}
                                    customColumnCount={visibleFields.length}
                                  />
                                ))}
                                <QuickAddRow
                                  status={task.status}
                                  subtaskOf={task.id}
                                  currentUserId={currentUserId}
                                  state={state}
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                      {showQuickAdd && (
                        <QuickAddRow
                          status={
                            controls.groupBy === "status"
                              ? (group.key as TaskStatusValue)
                              : "todo"
                          }
                          fixedProjectId={fixedProjectId}
                          projects={projects}
                          currentUserId={currentUserId}
                          state={state}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {tasks.length === 0 && (
              <p className={styles.listEmpty}>
                No tasks yet — use the “Add task…” row above to create the
                first one.
              </p>
            )}
            {tasks.length > 0 && visibleTasks.length === 0 && (
              <p className={styles.listEmpty}>
                No tasks match the current search or filters.{" "}
                <button
                  type="button"
                  className={styles.listEmptyBtn}
                  onClick={() =>
                    setControls(
                      createTaskViewControls({
                        groupBy: controls.groupBy,
                        sortBy: controls.sortBy,
                      })
                    )
                  }
                >
                  Clear them
                </button>
              </p>
            )}
          </div>
        </div>
      </div>

      {selectionActive && (
        <div className={styles.bulkBar} role="toolbar" aria-label="Bulk actions">
          <span className={styles.bulkCount}>
            {selectedTasks.length} selected
          </span>
          <span className={styles.menuWrap}>
            <button
              type="button"
              className={styles.bulkBtn}
              onClick={() =>
                setBulkMenu(bulkMenu === "status" ? null : "status")
              }
            >
              Set status
            </button>
            <Menu open={bulkMenu === "status"} onClose={() => setBulkMenu(null)}>
              <StatusPickerMenu
                current=""
                openBlockerCount={selectedTasks.reduce(
                  (sum, task) => sum + task.openBlockerCount,
                  0
                )}
                onPick={(status) => {
                  setBulkMenu(null);
                  void bulkPatch({ status });
                }}
              />
            </Menu>
          </span>
          <span className={styles.menuWrap}>
            <button
              type="button"
              className={styles.bulkBtn}
              onClick={() =>
                setBulkMenu(bulkMenu === "assignee" ? null : "assignee")
              }
            >
              Set assignee
            </button>
            <Menu
              open={bulkMenu === "assignee"}
              onClose={() => setBulkMenu(null)}
            >
              <AssigneePickerMenu
                current={null}
                members={members}
                onPick={(userId) => {
                  setBulkMenu(null);
                  void bulkPatch({ assigned_to: userId });
                }}
              />
            </Menu>
          </span>
          <span className={styles.menuWrap}>
            <button
              type="button"
              className={styles.bulkBtn}
              onClick={() => setBulkMenu(bulkMenu === "due" ? null : "due")}
            >
              Set due date
            </button>
            <Menu open={bulkMenu === "due"} onClose={() => setBulkMenu(null)}>
              <DatePickerMenu
                label="Due date"
                value={null}
                onPick={(date) => {
                  setBulkMenu(null);
                  void bulkPatch({ due_date: date });
                }}
              />
            </Menu>
          </span>
          <button
            type="button"
            className={`${styles.bulkBtn} ${styles.bulkBtnDanger}`}
            onClick={() => void bulkDelete()}
          >
            {confirmBulkDelete
              ? `Confirm delete ${selectedTasks.length}?`
              : "Delete"}
          </button>
          <button
            type="button"
            className={styles.bulkClose}
            onClick={() => {
              setSelectedIds(new Set());
              setConfirmBulkDelete(false);
            }}
            aria-label="Clear selection"
          >
            ✕
          </button>
        </div>
      )}

      {showModal && modalTask && (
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

/** Standalone list with its own state + modal (My Work, Team). */
export default function TaskList({
  initialTasks,
  members,
  currentUserId,
  fixedProjectId,
  projects,
  groupByOptions,
  showScope,
  defaultGroupBy,
  defaultScope,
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
      groupByOptions={groupByOptions}
      showScope={showScope}
      defaultGroupBy={defaultGroupBy}
      defaultScope={defaultScope}
    />
  );
}
