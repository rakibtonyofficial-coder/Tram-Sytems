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

export type TaskCustomFieldType =
  | "text"
  | "number"
  | "date"
  | "checkbox"
  | "dropdown"
  | "multi_select"
  | "url"
  | "email"
  | "phone";

export type TaskCustomFieldValue =
  | string
  | number
  | boolean
  | string[]
  | null;
export type TaskCustomFieldValues = Record<string, TaskCustomFieldValue>;

/* ============================================================
   Notion-style content blocks for a task's own page. Stored in
   tasks.blocks (JSONB array). The plain-text `description` is
   kept in sync from the blocks' text on every save so list
   previews and search keep working.
   ============================================================ */

export type TaskBlockType =
  | "text"
  | "heading"
  | "todo"
  | "bullet"
  | "quote"
  | "divider";

export type TaskBlock = {
  id: string;
  type: TaskBlockType;
  text?: string;
  checked?: boolean;
};

export const TASK_BLOCK_TYPES: TaskBlockType[] = [
  "text",
  "heading",
  "todo",
  "bullet",
  "quote",
  "divider",
];

/** Defensive read of the raw tasks.blocks JSONB value. */
export function parseTaskBlocks(value: unknown): TaskBlock[] {
  if (!Array.isArray(value)) return [];
  const blocks: TaskBlock[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.id !== "string" || raw.id.length === 0) continue;
    if (
      typeof raw.type !== "string" ||
      !TASK_BLOCK_TYPES.includes(raw.type as TaskBlockType)
    ) {
      continue;
    }
    blocks.push({
      id: raw.id,
      type: raw.type as TaskBlockType,
      text: typeof raw.text === "string" ? raw.text : undefined,
      checked: raw.checked === true,
    });
  }
  return blocks;
}

/** Plain text derived from blocks — written to tasks.description. */
export function blocksToPlainText(blocks: TaskBlock[]): string {
  return blocks
    .filter((block) => block.type !== "divider")
    .map((block) => (block.text ?? "").trim())
    .filter((text) => text.length > 0)
    .join("\n");
}

export type TaskTypeOption = {
  id: string;
  name: string;
  color: string;
};

export type TaskCustomFieldDefinition = {
  id: string;
  name: string;
  fieldType: TaskCustomFieldType;
  taskTypeId: string | null;
  options: string[];
  position: number;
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
  taskTypeId: string | null;
  customFieldValues: TaskCustomFieldValues;
  /** Notion-style page icon (a single emoji), or null. */
  icon: string | null;
  /** Notion-style content blocks for the task's own page. */
  blocks: TaskBlock[];
  title: string;
  description: string | null;
  status: TaskStatusValue;
  priority: TaskPriority;
  assignedTo: string | null;
  /** Who created the task (auth user id), for "Created by me" scopes. */
  createdBy: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimateMinutes: number | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /** Dependencies still open (blocker status is not done/cancelled). */
  openBlockerCount: number;
  /** Minutes from stopped time entries only (running timers excluded). */
  loggedMinutes: number;
  /** The live timer on this task, if anyone has one running. */
  runningEntry: TaskRunningEntry | null;
  subtasks: TaskViewSubtask[];
};

/* ============================================================
   Task detail (modal + full page): comments, time entries and
   dependencies, fetched when a task opens. Loaded by
   loadTaskDetail in src/lib/control/task-data.ts and returned by
   the inline actions in src/app/control/tasks/inline-actions.ts.
   ============================================================ */

export type TaskDetailComment = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
};

export type TaskDetailEntry = {
  id: string;
  minutes: number | null;
  startedAt: string | null;
  note: string | null;
  loggedOn: string;
  userId: string;
  userName: string;
};

/** A task referenced by a dependency edge (either direction). */
export type TaskDependencyRef = {
  id: string;
  title: string;
  status: TaskStatusValue;
  projectId: string;
};

export type TaskDetail = {
  comments: TaskDetailComment[];
  entries: TaskDetailEntry[];
  /** Stopped minutes across all entries. */
  loggedMinutes: number;
  /** The signed-in user's own running timer on this task, if any. */
  myRunningEntry: { id: string; startedAt: string } | null;
  /** Tasks this task waits on (task_dependencies.task_id = this). */
  blockedBy: TaskDependencyRef[];
  /** Tasks waiting on this one (depends_on_task_id = this). */
  blocking: TaskDependencyRef[];
  /** Same-project tasks that could still be added as blockers. */
  dependencyCandidates: TaskDependencyRef[];
};

/** Fields the inline actions accept for a task (or subtask) patch. */
export type TaskPatch = {
  title?: string;
  icon?: string | null;
  description?: string | null;
  status?: TaskStatusValue;
  priority?: TaskPriority;
  assigned_to?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  estimate_minutes?: number | null;
  task_type_id?: string | null;
  custom_field_values?: TaskCustomFieldValues;
};

export const TASK_STATUS_META: {
  value: TaskStatusValue;
  label: string;
  color: string;
}[] = [
  { value: "todo", label: "To do", color: "#6E6459" },
  { value: "in_progress", label: "In progress", color: "#175CD3" },
  { value: "review", label: "Review", color: "#B54708" },
  { value: "blocked", label: "Blocked", color: "#D92D20" },
  { value: "done", label: "Done", color: "#12805C" },
  { value: "cancelled", label: "Cancelled", color: "#9A8F83" },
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
  { value: "urgent", label: "Urgent", color: "#D92D20" },
  { value: "high", label: "High", color: "#B54708" },
  { value: "medium", label: "Medium", color: "#175CD3" },
  { value: "low", label: "Low", color: "#6E6459" },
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
  "#D92D20",
  "#B54708",
  "#12805C",
  "#175CD3",
  "#6941C6",
  "#C11574",
  "#0E7490",
  "#C24E0A",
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
