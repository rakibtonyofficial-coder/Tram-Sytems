import type { TaskPriority } from "./projects";

/**
 * View models for the ClickUp-style task experience (list, boards,
 * task modal). Assembled server-side from raw task / time-entry rows
 * (see src/lib/control/task-data.ts) and consumed by the client
 * components in src/app/control/ui/.
 */

export type TaskStatusValue =
  | "todo"
  | "in_progress"
  | "review"
  | "blocked"
  | "done"
  | "cancelled";

export type TaskViewMember = {
  id: string;
  name: string;
};

export type TaskViewSubtask = {
  id: string;
  parentId: string;
  title: string;
  status: TaskStatusValue;
  priority: TaskPriority;
  assignedTo: string | null;
  dueDate: string | null;
  estimateMinutes: number | null;
  createdAt: string;
};

export type TaskRunningEntry = {
  id: string;
  userId: string;
  startedAt: string;
};

export type TaskViewTask = {
  id: string;
  projectId: string;
  projectName: string | null;
  title: string;
  description: string | null;
  status: TaskStatusValue;
  priority: TaskPriority;
  assignedTo: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimateMinutes: number | null;
  position: number;
  createdAt: string;
  completedAt: string | null;
  /** Minutes from stopped time entries only (running timers excluded). */
  loggedMinutes: number;
  /** The live timer on this task, if anyone has one running. */
  runningEntry: TaskRunningEntry | null;
  subtasks: TaskViewSubtask[];
};

/** Fields the inline actions accept for a task (or subtask) patch. */
export type TaskPatch = {
  title?: string;
  description?: string | null;
  status?: TaskStatusValue;
  priority?: TaskPriority;
  assigned_to?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  estimate_minutes?: number | null;
};

export const TASK_STATUS_META: {
  value: TaskStatusValue;
  label: string;
  color: string;
}[] = [
  { value: "todo", label: "To do", color: "#a49bb5" },
  { value: "in_progress", label: "In progress", color: "#7dd3fc" },
  { value: "review", label: "Review", color: "#fcd34d" },
  { value: "blocked", label: "Blocked", color: "#f87171" },
  { value: "done", label: "Done", color: "#4ade80" },
  { value: "cancelled", label: "Cancelled", color: "#61596d" },
];

export const TASK_STATUS_ORDER: TaskStatusValue[] = TASK_STATUS_META.map(
  (meta) => meta.value
);

/** Statuses shown as board columns (cancelled stays off the boards). */
export const BOARD_STATUS_VALUES: TaskStatusValue[] = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];

export function statusMeta(status: string): {
  value: TaskStatusValue;
  label: string;
  color: string;
} {
  return (
    TASK_STATUS_META.find((meta) => meta.value === status) ??
    TASK_STATUS_META[0]
  );
}

export const PRIORITY_META: {
  value: TaskPriority;
  label: string;
  color: string;
}[] = [
  { value: "urgent", label: "Urgent", color: "#ef4444" },
  { value: "high", label: "High", color: "#f59e0b" },
  { value: "medium", label: "Medium", color: "#60a5fa" },
  { value: "low", label: "Low", color: "#8f879d" },
];

export function priorityMeta(priority: string): {
  value: TaskPriority;
  label: string;
  color: string;
} {
  return (
    PRIORITY_META.find((meta) => meta.value === priority) ?? PRIORITY_META[2]
  );
}

const AVATAR_COLORS = [
  "#ef4444",
  "#f59e0b",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
