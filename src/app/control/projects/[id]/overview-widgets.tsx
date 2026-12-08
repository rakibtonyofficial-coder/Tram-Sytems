"use client";

import { statusMeta } from "@/types/control/task-view";
import {
  Activity,
  AlarmClock,
  CalendarDays,
  Flag,
  ListChecks,
} from "lucide-react";
import Link from "next/link";
import detail from "./detail.module.css";
import styles from "../../ui/ui.module.css";

export type OverviewTaskRef = {
  id: string;
  title: string;
  dueDate: string;
  assigneeName: string | null;
};

export type OverviewActivityItem = {
  key: string;
  text: string;
  atLabel: string;
  taskId: string | null;
};

export type OverviewWidgetsData = {
  statusBreakdown: { status: string; count: number }[];
  totalTasks: number;
  overdue: OverviewTaskRef[];
  overdueCount: number;
  upcoming: OverviewTaskRef[];
  milestones: {
    id: string;
    name: string;
    dueDate: string | null;
    completed: boolean;
    overdue: boolean;
  }[];
  milestonePct: number;
  activity: OverviewActivityItem[];
};

function TaskRefRow({
  taskRef,
  danger,
  onOpen,
  projectId,
}: {
  taskRef: OverviewTaskRef;
  danger?: boolean;
  onOpen?: (taskId: string) => void;
  projectId: string;
}) {
  const content = <><span className={detail.widgetRowTitle}>{taskRef.title}</span><span className={detail.widgetRowMeta} style={danger ? { color: "#B42318" } : undefined}>{taskRef.dueDate}{taskRef.assigneeName ? ` · ${taskRef.assigneeName}` : ""}</span></>;
  if (!onOpen) {
    return <Link href={`/control/projects/${projectId}/tasks/${taskRef.id}`} className={detail.widgetRow}>{content}</Link>;
  }
  return (
    <button
      type="button"
      className={detail.widgetRow}
      onClick={() => onOpen(taskRef.id)}
    >
      {content}
    </button>
  );
}

/**
 * Overview widget grid: status breakdown, overdue, upcoming
 * deadlines, milestone progress and the recent-activity feed. All
 * data is computed server-side from the project's real rows; task
 * rows open the shared task modal (wired by ProjectTasks).
 */
export default function OverviewWidgets({
  data,
  onOpenTask,
  projectId,
}: {
  data: OverviewWidgetsData;
  onOpenTask?: (taskId: string) => void;
  projectId: string;
}) {
  const maxCount = Math.max(1, ...data.statusBreakdown.map((row) => row.count));

  return (
    <div className={detail.widgetGrid}>
      <section className={detail.widget}>
        <h3 className={detail.widgetTitle}><ListChecks size={17} aria-hidden /> Tasks by status</h3>
        {data.totalTasks === 0 ? (
          <p className={styles.cellMuted}>No tasks yet.</p>
        ) : (
          <div className={detail.widgetBars}>
            {data.statusBreakdown.map((row) => {
              const meta = statusMeta(row.status);
              return (
                <div key={row.status} className={detail.widgetBarRow}>
                  <span className={detail.widgetBarLabel}>{meta.label}</span>
                  <span className={detail.widgetBarTrack}>
                    <span
                      className={detail.widgetBarFill}
                      style={{
                        width: `${Math.round((row.count / maxCount) * 100)}%`,
                        background: meta.color,
                      }}
                    />
                  </span>
                  <span className={detail.widgetBarCount}>{row.count}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={detail.widget}>
        <h3 className={detail.widgetTitle}>
          <AlarmClock size={17} aria-hidden /> Overdue{data.overdueCount > 0 ? ` · ${data.overdueCount}` : ""}
        </h3>
        {data.overdue.length === 0 ? (
          <p className={styles.cellMuted}>Nothing overdue. 🎉</p>
        ) : (
          <div>
            {data.overdue.map((taskRef) => (
              <TaskRefRow
                key={taskRef.id}
                taskRef={taskRef}
                danger
                onOpen={onOpenTask}
                projectId={projectId}
              />
            ))}
            {data.overdueCount > data.overdue.length && (
              <p className={styles.cellMuted} style={{ marginTop: 6 }}>
                +{data.overdueCount - data.overdue.length} more overdue
              </p>
            )}
          </div>
        )}
      </section>

      <section className={detail.widget}>
        <h3 className={detail.widgetTitle}><CalendarDays size={17} aria-hidden /> Upcoming deadlines</h3>
        {data.upcoming.length === 0 ? (
          <p className={styles.cellMuted}>No dated open tasks ahead.</p>
        ) : (
          <div>
            {data.upcoming.map((taskRef) => (
              <TaskRefRow key={taskRef.id} taskRef={taskRef} onOpen={onOpenTask} projectId={projectId} />
            ))}
          </div>
        )}
      </section>

      <section className={detail.widget}>
        <h3 className={detail.widgetTitle}>
          <Flag size={17} aria-hidden /> Milestones · {data.milestonePct}%
        </h3>
        {data.milestones.length === 0 ? (
          <p className={styles.cellMuted}>No milestones yet.</p>
        ) : (
          <>
            <div className={styles.progressTrack}>
              <div
                className={styles.progressFill}
                style={{ width: `${data.milestonePct}%` }}
              />
            </div>
            <div style={{ marginTop: 10 }}>
              {data.milestones.map((milestone) => (
                <div key={milestone.id} className={detail.widgetRowStatic}>
                  <span className={detail.widgetRowTitle}>
                    {milestone.completed ? "✓ " : "◆ "}
                    {milestone.name}
                  </span>
                  <span
                    className={detail.widgetRowMeta}
                    style={
                      milestone.overdue ? { color: "#B42318" } : undefined
                    }
                  >
                    {milestone.dueDate ?? "no date"}
                    {milestone.overdue ? " · overdue" : ""}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className={`${detail.widget} ${detail.widgetWide}`}>
        <h3 className={detail.widgetTitle}><Activity size={17} aria-hidden /> Recent activity</h3>
        {data.activity.length === 0 ? (
          <p className={styles.cellMuted}>
            No activity yet — completed tasks, comments and logged time
            will show up here.
          </p>
        ) : (
          <div>
            {data.activity.map((item) => (
              <div key={item.key} className={detail.widgetRowStatic}>
                <span className={detail.widgetRowTitle}>{item.text}</span>
                <span className={detail.widgetRowMeta}>
                  {item.atLabel}
                  {item.taskId && (
                    <>
                      {" · "}
                      {onOpenTask ? <button type="button" className={detail.widgetLink} onClick={() => onOpenTask(item.taskId as string)}>open task</button> : <Link className={detail.widgetLink} href={`/control/projects/${projectId}/tasks/${item.taskId}`}>open task</Link>}
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
