export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "archived";

export type TaskStatus = "todo" | "in_progress" | "review" | "done";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type Project = {
  id: string;
  workspace_id: string;
  company_id: string | null;
  name: string;
  /** Notion-style page icon (a single emoji), or null. */
  icon?: string | null;
  description: string | null;
  status: ProjectStatus;
  start_date: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

export type Task = {
  id: string;
  workspace_id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string | null;
  start_date: string | null;
  due_date: string | null;
  estimate_minutes: number | null;
  position: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectDoc = {
  id: string;
  workspace_id: string;
  project_id: string;
  title: string;
  content: string;
  position: number;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskComment = {
  id: string;
  workspace_id: string;
  task_id: string;
  body: string;
  created_by: string;
  created_at: string;
};

export type TimeEntry = {
  id: string;
  workspace_id: string;
  task_id: string;
  user_id: string;
  minutes: number | null;
  note: string | null;
  logged_on: string;
  created_at: string;
};

export const TASK_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
];

export const TASK_PRIORITIES: TaskPriority[] = [
  "low",
  "medium",
  "high",
  "urgent",
];

export const PROJECT_STATUSES: ProjectStatus[] = [
  "planning",
  "active",
  "on_hold",
  "completed",
  "archived",
];

/**
 * Widened status set from the projects-depth migration
 * (20261207003000): PROJECT_STATUSES above stays at the original five
 * values on purpose — projects/[id]/actions.ts and
 * projects/inline-actions.ts use it as the PRE-migration fallback list
 * (a status outside it falls back to the project's current status when
 * the depth columns are not live yet), so widening it would break that
 * fallback. New surfaces (projects index filter + board, template /
 * inline validation) use this list instead.
 */
export type ProjectStatusWide =
  | ProjectStatus
  | "not_started"
  | "at_risk"
  | "cancelled";

export const PROJECT_STATUSES_WIDE: ProjectStatusWide[] = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];
