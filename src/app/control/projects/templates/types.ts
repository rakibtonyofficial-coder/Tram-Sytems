// Types + helpers for project templates (spec Page 4.3).
// A template's blueprint is a jsonb document:
//   { tasks: [{ title, description, priority, estimate_minutes, offset_days,
//               subtasks: [{ title }] }],
//     milestones: [{ name, offset_days }] }
// offset_days is always relative to the project's start date: when a
// project is created from a template, due dates are start + offset_days.
// A blueprint task's subtasks are title-only: on instantiate they become
// real subtasks (parent_id set, status todo) under the created task.

export type BlueprintSubtask = {
  title: string;
};

export type BlueprintTask = {
  title: string;
  description: string | null;
  priority: string;
  estimate_minutes: number | null;
  offset_days: number;
  subtasks: BlueprintSubtask[];
};

export type BlueprintMilestone = {
  name: string;
  offset_days: number;
};

export type Blueprint = {
  tasks: BlueprintTask[];
  milestones: BlueprintMilestone[];
};

export type ProjectTemplate = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  blueprint: Blueprint;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export const TEMPLATE_TASK_PRIORITIES = [
  "low",
  "medium",
  "high",
  "urgent",
] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

function asNullableInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

// Defensive parse: the jsonb column is only ever written by this module,
// but a hand-edited or legacy row must never crash the pages.
export function parseBlueprint(value: unknown): Blueprint {
  const root = asRecord(value);

  const tasks: BlueprintTask[] = [];
  if (Array.isArray(root.tasks)) {
    for (const raw of root.tasks) {
      const task = asRecord(raw);
      const title = asText(task.title);
      if (!title) continue;
      const priority =
        typeof task.priority === "string" &&
        (TEMPLATE_TASK_PRIORITIES as readonly string[]).includes(task.priority)
          ? task.priority
          : "medium";
      const subtasks: BlueprintSubtask[] = [];
      if (Array.isArray(task.subtasks)) {
        for (const rawSub of task.subtasks) {
          const subTitle =
            typeof rawSub === "string"
              ? asText(rawSub)
              : asText(asRecord(rawSub).title);
          if (subTitle) subtasks.push({ title: subTitle });
        }
      }
      tasks.push({
        title,
        description: asText(task.description),
        priority,
        estimate_minutes: asNullableInt(task.estimate_minutes),
        offset_days: asNonNegativeInt(task.offset_days),
        subtasks,
      });
    }
  }

  const milestones: BlueprintMilestone[] = [];
  if (Array.isArray(root.milestones)) {
    for (const raw of root.milestones) {
      const milestone = asRecord(raw);
      const name = asText(milestone.name);
      if (!name) continue;
      milestones.push({
        name,
        offset_days: asNonNegativeInt(milestone.offset_days),
      });
    }
  }

  return { tasks, milestones };
}

// Whole days between two YYYY-MM-DD dates (due - start), never negative:
// a task due before the project starts becomes a day-0 task.
export function offsetDaysBetween(
  startDate: string | null,
  dueDate: string | null
): number {
  if (!startDate || !dueDate) return 0;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(due)) return 0;
  const days = Math.round((due - start) / 86_400_000);
  return days > 0 ? days : 0;
}

// startDate (YYYY-MM-DD) + offset days -> YYYY-MM-DD (UTC math, no TZ drift).
export function addDaysToDate(startDate: string, offsetDays: number): string {
  const base = Date.parse(`${startDate}T00:00:00Z`);
  const shifted = new Date(base + offsetDays * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}
