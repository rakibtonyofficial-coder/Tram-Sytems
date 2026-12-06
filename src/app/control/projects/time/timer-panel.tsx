"use client";

import { useEffect, useState } from "react";
import { startTimer, stopTimer } from "./actions";
import styles from "../../ui/ui.module.css";

export type TimerTaskOption = {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  mine: boolean;
};

export type RunningTimer = {
  id: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  projectName: string;
  startedAt: string;
};

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

function TaskOptions({ tasks }: { tasks: TimerTaskOption[] }) {
  const mine = tasks.filter((task) => task.mine);
  const others = tasks.filter((task) => !task.mine);
  const renderOption = (task: TimerTaskOption) => (
    <option key={task.id} value={task.id}>
      {task.title} · {task.projectName}
    </option>
  );
  return (
    <>
      {mine.length > 0 && (
        <optgroup label="Assigned to me">{mine.map(renderOption)}</optgroup>
      )}
      {others.length > 0 && (
        <optgroup label="All open tasks">{others.map(renderOption)}</optgroup>
      )}
    </>
  );
}

export default function TimerPanel({
  running,
  tasks,
  timerReady,
}: {
  running: RunningTimer | null;
  tasks: TimerTaskOption[];
  timerReady: boolean;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>Timer</h2>
      {!timerReady ? (
        <p className={styles.panelHint}>
          The live timer arrives with the Projects depth migration
          (20261207003000_projects_depth.sql). Manual entries and the
          timesheet below keep working in the meantime.
        </p>
      ) : running ? (
        <>
          <p className={styles.panelHint}>
            Running on <strong>{running.taskTitle}</strong> ·{" "}
            {running.projectName} · started{" "}
            {new Date(running.startedAt).toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <p
            className={styles.mono}
            style={{ fontSize: 34, fontWeight: 700, margin: "6px 0 16px" }}
            aria-live="off"
          >
            {formatElapsed(nowMs - new Date(running.startedAt).getTime())}
          </p>
          <form action={stopTimer}>
            <input type="hidden" name="entry_id" value={running.id} />
            <button type="submit" className={styles.btnDanger}>
              Stop timer
            </button>
          </form>
        </>
      ) : (
        <>
          <p className={styles.panelHint}>
            Start a timer on a task — it keeps running on the server, so it
            survives refreshes. Starting a new timer stops any other timer
            you have running.
          </p>
          <form action={startTimer} className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Task</span>
              <select
                className={styles.select}
                name="task_id"
                required
                defaultValue={tasks[0]?.id ?? ""}
              >
                <TaskOptions tasks={tasks} />
              </select>
            </label>
            <div>
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={tasks.length === 0}
              >
                Start timer
              </button>
            </div>
          </form>
          {tasks.length === 0 && (
            <p className={styles.cardMeta}>
              No open tasks to time right now.
            </p>
          )}
        </>
      )}
    </section>
  );
}
