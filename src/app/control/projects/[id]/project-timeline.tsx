"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { updateTaskInline } from "../../tasks/inline-actions";
import detail from "./detail.module.css";
import styles from "../../ui/ui.module.css";

export type TimelineTask = {
  id: string;
  title: string;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  createdAt: string;
};

export type TimelineMilestone = {
  id: string;
  name: string;
  dueDate: string | null;
  completed: boolean;
};

export type TimelineDependency = {
  taskId: string;
  dependsOnTaskId: string;
};

const ROW_H = 28;
const AXIS_H = 34;

function toDayNumber(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00Z`).getTime() / 86400000;
}

function shiftDate(dateStr: string, days: number): string {
  const ms = (toDayNumber(dateStr) + days) * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

function monthStarts(min: string, max: string): { date: string; label: string }[] {
  const result: { date: string; label: string }[] = [];
  const cursor = new Date(`${min.slice(0, 7)}-01T00:00:00Z`);
  const end = new Date(`${max}T00:00:00Z`);
  const format = new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    result.push({ date: iso, label: format.format(cursor) });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

/**
 * Timeline tab (client): bars run from start_date (falling back to
 * the created date) to due_date, month gridlines + labels span the
 * axis, dependency arrows connect blocker → dependent, and bars can
 * be dragged horizontally to reschedule (start + due shift together
 * via updateTaskInline, optimistic with revert).
 */
export default function ProjectTimeline({
  projectId,
  initialTasks,
  milestones,
  dependencies,
  todayStr,
}: {
  projectId: string;
  initialTasks: TimelineTask[];
  milestones: TimelineMilestone[];
  dependencies: TimelineDependency[];
  todayStr: string;
}) {
  const [tasks, setTasks] = useState(initialTasks);
  const [seenInitial, setSeenInitial] = useState(initialTasks);
  if (seenInitial !== initialTasks) {
    setSeenInitial(initialTasks);
    setTasks(initialTasks);
  }
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    taskId: string;
    deltaDays: number;
  } | null>(null);
  const tracksRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    taskId: string;
    startX: number;
    rangeDays: number;
    moved: boolean;
    deltaDays: number;
  } | null>(null);

  const datedMilestones = milestones.filter((m) => m.dueDate);

  // ---- Range ----
  const dates: string[] = [todayStr];
  for (const task of tasks) {
    dates.push(task.startDate ?? task.createdAt.slice(0, 10));
    if (task.dueDate) dates.push(task.dueDate);
  }
  for (const milestone of datedMilestones) {
    dates.push(milestone.dueDate as string);
  }
  let min = dates.reduce((a, b) => (a < b ? a : b));
  let max = dates.reduce((a, b) => (a > b ? a : b));
  // Pad the range so bars never hug the edges and months have room.
  min = shiftDate(min, -3);
  max = shiftDate(max, 3);
  const rangeDays = Math.max(1, toDayNumber(max) - toDayNumber(min));
  const pct = (dateStr: string) =>
    Math.min(
      100,
      Math.max(0, ((toDayNumber(dateStr) - toDayNumber(min)) / rangeDays) * 100)
    );
  const months = monthStarts(min, max);

  const effectiveStart = (task: TimelineTask) =>
    task.startDate ?? task.createdAt.slice(0, 10);
  const displayStart = (task: TimelineTask) =>
    drag?.taskId === task.id && task.dueDate
      ? shiftDate(effectiveStart(task), drag.deltaDays)
      : effectiveStart(task);
  const displayDue = (task: TimelineTask) =>
    task.dueDate
      ? drag?.taskId === task.id
        ? shiftDate(task.dueDate, drag.deltaDays)
        : task.dueDate
      : null;

  // ---- Drag handling ----
  async function commitDrag(taskId: string, deltaDays: number) {
    if (deltaDays === 0) return;
    const task = tasks.find((row) => row.id === taskId);
    if (!task) return;
    const previous = tasks;
    const patch: { start_date?: string; due_date?: string } = {};
    const nextStart = shiftDate(effectiveStart(task), deltaDays);
    if (task.dueDate) {
      patch.start_date = nextStart;
      patch.due_date = shiftDate(task.dueDate, deltaDays);
    } else {
      // A dot (undated) task: dropping it gives it that due date.
      patch.due_date = shiftDate(effectiveStart(task), deltaDays);
    }
    setTasks((current) =>
      current.map((row) =>
        row.id === taskId
          ? {
              ...row,
              startDate: patch.start_date ?? row.startDate,
              dueDate: patch.due_date ?? row.dueDate,
            }
          : row
      )
    );
    const result = await updateTaskInline(taskId, patch);
    if (!result.ok) {
      setTasks(previous);
      setError(result.error);
    } else {
      setError(null);
    }
  }

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const active = dragRef.current;
      if (!active) return;
      const width = tracksRef.current?.getBoundingClientRect().width ?? 0;
      if (width <= 0) return;
      const deltaDays = Math.round(
        ((event.clientX - active.startX) / width) * active.rangeDays
      );
      if (deltaDays !== 0) active.moved = true;
      active.deltaDays = deltaDays;
      setDrag({ taskId: active.taskId, deltaDays });
    }
    function onUp() {
      const active = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (active && active.moved && active.deltaDays !== 0) {
        void commitDrag(active.taskId, active.deltaDays);
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  function beginDrag(event: React.PointerEvent, task: TimelineTask) {
    dragRef.current = {
      taskId: task.id,
      startX: event.clientX,
      rangeDays,
      moved: false,
      deltaDays: 0,
    };
    setDrag({ taskId: task.id, deltaDays: 0 });
  }

  const rowIndexById = new Map(tasks.map((task, index) => [task.id, index]));
  const arrows = dependencies
    .map((dep) => {
      const blocker = tasks.find((task) => task.id === dep.dependsOnTaskId);
      const dependent = tasks.find((task) => task.id === dep.taskId);
      if (!blocker || !dependent || !blocker.dueDate) return null;
      const fromIndex = rowIndexById.get(blocker.id) as number;
      const toIndex = rowIndexById.get(dependent.id) as number;
      const x1 = pct(blocker.dueDate) * 10;
      const x2 = pct(effectiveStart(dependent)) * 10;
      const y1 = fromIndex * ROW_H + ROW_H / 2;
      const y2 = toIndex * ROW_H + ROW_H / 2;
      const midX = Math.max(x1 + 40, (x1 + x2) / 2);
      return {
        key: `${dep.dependsOnTaskId}-${dep.taskId}`,
        path: `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`,
        x2,
        y2,
      };
    })
    .filter(Boolean) as { key: string; path: string; x2: number; y2: number }[];

  if (tasks.length === 0 && datedMilestones.length === 0) {
    return (
      <p className={styles.cellMuted}>
        Nothing to place on a timeline yet — add a task or a milestone
        and it will show up here.
      </p>
    );
  }

  const chartHeight = AXIS_H + (tasks.length + datedMilestones.length) * ROW_H;

  return (
    <div>
      <p className={styles.panelHint}>
        Bars run from each task&apos;s start date (or the day it was
        created) to its due date — drag a bar to reschedule. Arrows run
        from a blocking task to the task it blocks. Milestones are
        diamonds; the pale line is today.
      </p>
      {error && (
        <p style={{ color: "#fca5a5", fontSize: 12 }} role="alert">
          {error}
        </p>
      )}
      <div className={detail.timeline}>
        <div className={detail.timelineAxis} style={{ position: "relative", height: AXIS_H }}>
          {months.map((month) => (
            <span
              key={month.date}
              className={detail.timelineMonthLabel}
              style={{ left: `calc(190px + (100% - 190px) * ${pct(month.date) / 100})` }}
            >
              {month.label}
            </span>
          ))}
          <span style={{ position: "absolute", right: 0 }}>{max}</span>
        </div>
        <div style={{ position: "relative" }} ref={tracksRef}>
          {/* Month gridlines across all rows */}
          {months.map((month) => (
            <span
              key={`grid-${month.date}`}
              className={detail.timelineGridline}
              style={{
                left: `calc(190px + (100% - 190px) * ${pct(month.date) / 100})`,
                height: chartHeight - AXIS_H,
              }}
            />
          ))}
          {/* Dependency arrows (tracks area only: labels take 190px) */}
          {arrows.length > 0 && (
            <svg
              className={detail.timelineArrows}
              viewBox={`0 0 1000 ${(tasks.length) * ROW_H}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {arrows.map((arrow) => (
                <g key={arrow.key}>
                  <path
                    d={arrow.path}
                    fill="none"
                    stroke="rgba(255, 157, 157, 0.65)"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle cx={arrow.x2} cy={arrow.y2} r="3" fill="#ff9d9d" />
                </g>
              ))}
            </svg>
          )}
          {tasks.map((task) => {
            const start = displayStart(task);
            const due = displayDue(task);
            const startPct = pct(start);
            const isDone = task.status === "done";
            const isOverdue =
              !!task.dueDate &&
              task.dueDate < todayStr &&
              !isDone &&
              task.status !== "cancelled";
            return (
              <div key={task.id} className={detail.timelineRow}>
                <div className={detail.timelineLabel}>
                  <Link href={`/control/projects/${projectId}/tasks/${task.id}`}>
                    {task.title}
                  </Link>
                  <span className={detail.timelineMeta}>
                    {task.status}
                    {due ? ` · due ${due}` : " · no due date"}
                    {isDone ? " · ✓ done" : ""}
                    {isOverdue ? " · overdue" : ""}
                  </span>
                </div>
                <div className={detail.timelineTrack}>
                  <span
                    className={detail.timelineToday}
                    style={{ left: `${pct(todayStr)}%` }}
                  />
                  {due ? (
                    <span
                      className={`${detail.timelineBar} ${
                        isDone
                          ? detail.timelineBarDone
                          : isOverdue
                            ? detail.timelineBarOverdue
                            : ""
                      } ${detail.timelineBarDraggable}`}
                      style={{
                        left: `${startPct}%`,
                        width: `${Math.max(pct(due) - startPct, 1.5)}%`,
                      }}
                      onPointerDown={(event) => beginDrag(event, task)}
                      title="Drag to reschedule"
                    />
                  ) : (
                    <span
                      className={`${detail.timelineDot} ${detail.timelineBarDraggable}`}
                      style={{ left: `${startPct}%` }}
                      onPointerDown={(event) => beginDrag(event, task)}
                      title="Drag to set a due date"
                    />
                  )}
                </div>
              </div>
            );
          })}
          {datedMilestones.map((milestone) => (
            <div key={milestone.id} className={detail.timelineRow}>
              <div className={detail.timelineLabel}>
                ◆ {milestone.name}
                <span className={detail.timelineMeta}>
                  milestone · due {milestone.dueDate}
                  {milestone.completed ? " · ✓ complete" : ""}
                </span>
              </div>
              <div className={detail.timelineTrack}>
                <span
                  className={detail.timelineToday}
                  style={{ left: `${pct(todayStr)}%` }}
                />
                <span
                  className={`${detail.timelineDiamond} ${
                    milestone.completed ? detail.timelineDiamondDone : ""
                  }`}
                  style={{ left: `${pct(milestone.dueDate as string)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
