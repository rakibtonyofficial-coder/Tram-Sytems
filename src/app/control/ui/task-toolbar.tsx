"use client";

import { useState, type ReactNode } from "react";
import { ListFilter, Search } from "lucide-react";
import { addDays } from "@/lib/control/people";
import type { TaskPriority } from "@/types/control/projects";
import {
  PRIORITY_META,
  TASK_STATUS_META,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewTask,
} from "@/types/control/task-view";
import { Avatar, Menu, PriorityFlag } from "./task-bits";
import styles from "./task-list.module.css";

/* ============================================================
   Shared view controls for the task surfaces: search, filters,
   grouping, sorting and (My Work) scope tabs. Everything is
   client-side over the already-loaded dataset — filtering never
   round-trips. TaskListView renders the toolbar in list mode;
   the boards render it in "board" mode (search + filters only,
   columns stay status-based).
   ============================================================ */

export type TaskDueFilter = "any" | "overdue" | "today" | "week" | "none";
export type TaskGroupBy = "status" | "assignee" | "project" | "priority";
export type TaskSortBy = "due" | "created" | "priority" | "title";
export type TaskScope = "mine" | "created" | "all";

/** Assignee filter value for tasks with nobody assigned. */
export const UNASSIGNED_FILTER = "__unassigned__";

export type TaskViewControls = {
  search: string;
  assignees: string[];
  statuses: TaskStatusValue[];
  priorities: TaskPriority[];
  due: TaskDueFilter;
  groupBy: TaskGroupBy;
  sortBy: TaskSortBy;
  scope: TaskScope;
};

export function createTaskViewControls(
  overrides?: Partial<TaskViewControls>
): TaskViewControls {
  return {
    search: "",
    assignees: [],
    statuses: [],
    priorities: [],
    due: "any",
    groupBy: "status",
    sortBy: "created",
    scope: "all",
    ...overrides,
  };
}

export function countActiveFilters(controls: TaskViewControls): number {
  let count = 0;
  if (controls.assignees.length > 0) count += 1;
  if (controls.statuses.length > 0) count += 1;
  if (controls.priorities.length > 0) count += 1;
  if (controls.due !== "any") count += 1;
  return count;
}

export function hasActiveFilters(controls: TaskViewControls): boolean {
  return countActiveFilters(controls) > 0 || controls.search.trim() !== "";
}

function matchesDue(
  task: TaskViewTask,
  due: TaskDueFilter,
  today: string
): boolean {
  switch (due) {
    case "any":
      return true;
    case "none":
      return task.dueDate == null;
    case "today":
      return task.dueDate === today;
    case "overdue":
      return (
        !!task.dueDate &&
        task.dueDate < today &&
        task.status !== "done" &&
        task.status !== "cancelled"
      );
    case "week":
      return (
        !!task.dueDate && task.dueDate >= today && task.dueDate <= addDays(today, 6)
      );
  }
}

/** Scope → search → field filters, in that order. */
export function filterTaskList(
  tasks: TaskViewTask[],
  controls: TaskViewControls,
  currentUserId: string,
  today: string
): TaskViewTask[] {
  const query = controls.search.trim().toLowerCase();
  return tasks.filter((task) => {
    if (controls.scope === "mine" && task.assignedTo !== currentUserId) {
      return false;
    }
    if (controls.scope === "created" && task.createdBy !== currentUserId) {
      return false;
    }
    if (query && !task.title.toLowerCase().includes(query)) return false;
    if (controls.assignees.length > 0) {
      const key = task.assignedTo ?? UNASSIGNED_FILTER;
      if (!controls.assignees.includes(key)) return false;
    }
    if (
      controls.statuses.length > 0 &&
      !controls.statuses.includes(task.status)
    ) {
      return false;
    }
    if (
      controls.priorities.length > 0 &&
      !controls.priorities.includes(task.priority)
    ) {
      return false;
    }
    return matchesDue(task, controls.due, today);
  });
}

const PRIORITY_RANK = new Map(
  PRIORITY_META.map((meta, index) => [meta.value, index])
);

export function sortTaskList(
  tasks: TaskViewTask[],
  sortBy: TaskSortBy
): TaskViewTask[] {
  const sorted = [...tasks];
  switch (sortBy) {
    case "due":
      sorted.sort((a, b) => {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return a.createdAt.localeCompare(b.createdAt);
      });
      break;
    case "created":
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      break;
    case "priority":
      sorted.sort(
        (a, b) =>
          (PRIORITY_RANK.get(a.priority) ?? 99) -
          (PRIORITY_RANK.get(b.priority) ?? 99)
      );
      break;
    case "title":
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
  }
  return sorted;
}

export type TaskGroup = {
  key: string;
  label: string;
  color?: string;
  memberId?: string | null;
  tasks: TaskViewTask[];
};

/** Derive the rendered sections for the active grouping. */
export function groupTaskList(
  tasks: TaskViewTask[],
  groupBy: TaskGroupBy,
  members: TaskViewMember[]
): TaskGroup[] {
  if (groupBy === "status") {
    return TASK_STATUS_META.map((meta) => ({
      key: meta.value,
      label: meta.label,
      color: meta.color,
      tasks: tasks.filter((task) => task.status === meta.value),
    }));
  }
  if (groupBy === "priority") {
    return PRIORITY_META.map((meta) => ({
      key: meta.value,
      label: `${meta.label} priority`,
      color: meta.color,
      tasks: tasks.filter((task) => task.priority === meta.value),
    })).filter((group) => group.tasks.length > 0);
  }
  if (groupBy === "assignee") {
    const groups: TaskGroup[] = [];
    for (const member of members) {
      const mine = tasks.filter((task) => task.assignedTo === member.id);
      if (mine.length > 0) {
        groups.push({
          key: member.id,
          label: member.name,
          memberId: member.id,
          tasks: mine,
        });
      }
    }
    const unassigned = tasks.filter((task) => !task.assignedTo);
    if (unassigned.length > 0) {
      groups.push({
        key: UNASSIGNED_FILTER,
        label: "Unassigned",
        memberId: null,
        tasks: unassigned,
      });
    }
    return groups;
  }
  // project
  const byProject = new Map<string, TaskGroup>();
  for (const task of tasks) {
    const key = task.projectId;
    const existing = byProject.get(key);
    if (existing) {
      existing.tasks.push(task);
    } else {
      byProject.set(key, {
        key,
        label: task.projectName ?? "Project",
        tasks: [task],
      });
    }
  }
  return [...byProject.values()].sort((a, b) =>
    a.label.localeCompare(b.label)
  );
}

/* ============================================================
   The toolbar component
   ============================================================ */

const DUE_OPTIONS: { value: TaskDueFilter; label: string }[] = [
  { value: "any", label: "Any due date" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due this week" },
  { value: "none", label: "No due date" },
];

const GROUP_LABELS: Record<TaskGroupBy, string> = {
  status: "Status",
  assignee: "Assignee",
  project: "Project",
  priority: "Priority",
};

const SORT_LABELS: Record<TaskSortBy, string> = {
  due: "Due date",
  created: "Created",
  priority: "Priority",
  title: "Title",
};

function CheckItem({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`${styles.menuItem} ${checked ? styles.menuItemCurrent : ""}`}
      onClick={onToggle}
      aria-pressed={checked}
    >
      <span className={styles.filterCheck}>{checked ? "✓" : ""}</span>
      {children}
    </button>
  );
}

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

export function TaskToolbar({
  controls,
  onChange,
  members,
  groupByOptions,
  showScope = false,
  variant = "list",
  extraControls,
}: {
  controls: TaskViewControls;
  onChange: (next: TaskViewControls) => void;
  members: TaskViewMember[];
  groupByOptions?: TaskGroupBy[];
  showScope?: boolean;
  variant?: "list" | "board";
  /** Extra controls rendered at the toolbar's right edge (the
   *  list passes its column Properties menu here). */
  extraControls?: ReactNode;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const activeFilters = countActiveFilters(controls);
  const set = (patch: Partial<TaskViewControls>) =>
    onChange({ ...controls, ...patch });

  return (
    <div className={styles.toolbar}>
      {showScope && (
        <div className={styles.scopeTabs} role="tablist" aria-label="Task scope">
          {(
            [
              { value: "mine", label: "Assigned to me" },
              { value: "created", label: "Created by me" },
              { value: "all", label: "All" },
            ] as { value: TaskScope; label: string }[]
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={controls.scope === tab.value}
              className={`${styles.scopeTab} ${controls.scope === tab.value ? styles.scopeTabActive : ""}`}
              onClick={() => set({ scope: tab.value })}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <span className={styles.searchWrap}>
        <Search size={14} aria-hidden className={styles.searchIcon} />
        <input
          className={styles.toolbarSearch}
          value={controls.search}
          onChange={(event) => set({ search: event.target.value })}
          placeholder="Search tasks…"
          aria-label="Search tasks by title"
        />
      </span>

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={`${styles.toolbarBtn} ${activeFilters > 0 ? styles.toolbarBtnActive : ""}`}
          onClick={() => setFilterOpen((open) => !open)}
          aria-expanded={filterOpen}
        >
          <ListFilter size={14} aria-hidden />
          Filter
          {activeFilters > 0 && (
            <span className={styles.filterCount}>{activeFilters}</span>
          )}
        </button>
        <Menu open={filterOpen} onClose={() => setFilterOpen(false)} align="right">
          <div className={styles.filterMenu}>
            <p className={styles.menuLabel}>Assignee</p>
            <CheckItem
              checked={controls.assignees.includes(UNASSIGNED_FILTER)}
              onToggle={() =>
                set({
                  assignees: toggleValue(controls.assignees, UNASSIGNED_FILTER),
                })
              }
            >
              <span className={styles.avatarEmpty}>?</span>
              Unassigned
            </CheckItem>
            {members.map((member) => (
              <CheckItem
                key={member.id}
                checked={controls.assignees.includes(member.id)}
                onToggle={() =>
                  set({
                    assignees: toggleValue(controls.assignees, member.id),
                  })
                }
              >
                <Avatar userId={member.id} name={member.name} size={20} />
                {member.name}
              </CheckItem>
            ))}

            <p className={styles.menuLabel}>Status</p>
            {TASK_STATUS_META.map((meta) => (
              <CheckItem
                key={meta.value}
                checked={controls.statuses.includes(meta.value)}
                onToggle={() =>
                  set({ statuses: toggleValue(controls.statuses, meta.value) })
                }
              >
                <span
                  className={styles.pillDot}
                  style={{ background: meta.color }}
                />
                {meta.label}
              </CheckItem>
            ))}

            <p className={styles.menuLabel}>Priority</p>
            {PRIORITY_META.map((meta) => (
              <CheckItem
                key={meta.value}
                checked={controls.priorities.includes(meta.value)}
                onToggle={() =>
                  set({
                    priorities: toggleValue(controls.priorities, meta.value),
                  })
                }
              >
                <PriorityFlag priority={meta.value} />
                {meta.label}
              </CheckItem>
            ))}

            <p className={styles.menuLabel}>Due</p>
            {DUE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`${styles.menuItem} ${controls.due === option.value ? styles.menuItemCurrent : ""}`}
                onClick={() => set({ due: option.value })}
              >
                <span className={styles.filterCheck}>
                  {controls.due === option.value ? "●" : ""}
                </span>
                {option.label}
              </button>
            ))}

            {activeFilters > 0 && (
              <button
                type="button"
                className={styles.filterClear}
                onClick={() =>
                  set({
                    assignees: [],
                    statuses: [],
                    priorities: [],
                    due: "any",
                  })
                }
              >
                Clear all filters
              </button>
            )}
          </div>
        </Menu>
      </span>

      {variant === "list" && groupByOptions && groupByOptions.length > 1 && (
        <label className={styles.toolbarSelectWrap}>
          <span className={styles.toolbarSelectLabel}>Group</span>
          <select
            className={styles.toolbarSelect}
            value={controls.groupBy}
            onChange={(event) =>
              set({ groupBy: event.target.value as TaskGroupBy })
            }
            aria-label="Group tasks by"
          >
            {groupByOptions.map((option) => (
              <option key={option} value={option}>
                {GROUP_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      )}

      {variant === "list" && (
        <label className={styles.toolbarSelectWrap}>
          <span className={styles.toolbarSelectLabel}>Sort</span>
          <select
            className={styles.toolbarSelect}
            value={controls.sortBy}
            onChange={(event) =>
              set({ sortBy: event.target.value as TaskSortBy })
            }
            aria-label="Sort tasks by"
          >
            {(Object.keys(SORT_LABELS) as TaskSortBy[]).map((option) => (
              <option key={option} value={option}>
                {SORT_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      )}

      {extraControls}
    </div>
  );
}
