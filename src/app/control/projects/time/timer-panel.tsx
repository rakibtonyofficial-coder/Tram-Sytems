"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  startTimerInline,
  stopTimerInline,
} from "../../tasks/inline-actions";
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

export default function TimerPanel({
  running,
  tasks,
  timerReady,
}: {
  running: RunningTimer | null;
  tasks: TimerTaskOption[];
  timerReady: boolean;
}) {
  const router = useRouter();
  const [localRunning, setLocalRunning] = useState<RunningTimer | null>(
    running,
  );
  const [query, setQuery] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    tasks[0]?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Keep local state in step with the server (week navigation,
  // a timer started/stopped elsewhere, router.refresh() below).
  // Render-phase adjustment is the React-endorsed way to reset
  // state on a prop change (same pattern as ui/task-list.tsx).
  const [seenRunning, setSeenRunning] = useState(running);
  if (seenRunning !== running) {
    setSeenRunning(running);
    setLocalRunning(running);
  }

  useEffect(() => {
    if (!localRunning) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [localRunning]);

  const filteredTasks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tasks;
    return tasks.filter(
      (task) =>
        task.title.toLowerCase().includes(needle) ||
        task.projectName.toLowerCase().includes(needle),
    );
  }, [tasks, query]);

  // Keep a valid selection while the filter changes.
  const effectiveSelectedId = filteredTasks.some(
    (task) => task.id === selectedTaskId,
  )
    ? selectedTaskId
    : (filteredTasks[0]?.id ?? "");

  async function handleStart() {
    const task = tasks.find((item) => item.id === effectiveSelectedId);
    if (!task || busy) return;
    setBusy(true);
    setError(null);
    const result = await startTimerInline(task.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLocalRunning({
      id: result.entry.id,
      taskId: task.id,
      taskTitle: task.title,
      projectId: task.projectId,
      projectName: task.projectName,
      startedAt: result.entry.startedAt,
    });
    setNowMs(Date.now());
    // Refresh server data (stats strip, running-now list, grid)
    // without a page reload.
    router.refresh();
  }

  async function handleStop() {
    if (!localRunning || busy) return;
    const stopping = localRunning;
    setBusy(true);
    setError(null);
    const result = await stopTimerInline(stopping.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLocalRunning(null);
    router.refresh();
  }

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>Timer</h2>
      {!timerReady ? (
        <p className={styles.panelHint}>
          The live timer arrives with the Projects depth migration
          (20261207003000_projects_depth.sql). Manual entries and the
          timesheet below keep working in the meantime.
        </p>
      ) : localRunning ? (
        <>
          <p className={styles.panelHint}>
            Running on <strong>{localRunning.taskTitle}</strong> ·{" "}
            {localRunning.projectName} · started{" "}
            {new Date(localRunning.startedAt).toLocaleTimeString("en-GB", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <p
            className={styles.mono}
            style={{ fontSize: 34, fontWeight: 700, margin: "6px 0 16px" }}
            aria-live="off"
          >
            {formatElapsed(nowMs - new Date(localRunning.startedAt).getTime())}
          </p>
          {error && (
            <div className={styles.error} style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}
          <button
            type="button"
            className={styles.btnDanger}
            disabled={busy}
            onClick={() => void handleStop()}
          >
            {busy ? "Stopping…" : "Stop timer"}
          </button>
        </>
      ) : (
        <>
          <p className={styles.panelHint}>
            Start a timer on a task — it keeps running on the server, so it
            survives refreshes. Starting a new timer stops any other timer
            you have running.
          </p>
          <div className={styles.form}>
            <label className={styles.field}>
              <span className={styles.label}>Task</span>
              <input
                className={styles.input}
                type="text"
                placeholder="Search tasks or projects…"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div
              role="listbox"
              aria-label="Tasks"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                maxHeight: 220,
                overflowY: "auto",
              }}
            >
              {filteredTasks.map((task) => {
                const selected = task.id === effectiveSelectedId;
                return (
                  <button
                    key={task.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => setSelectedTaskId(task.id)}
                    className={selected ? styles.btnPrimary : styles.btnGhost}
                    style={{
                      justifyContent: "flex-start",
                      padding: "9px 12px",
                      fontSize: 12,
                    }}
                  >
                    {task.title} · {task.projectName}
                    {task.mine ? " · assigned to me" : ""}
                  </button>
                );
              })}
              {filteredTasks.length === 0 && (
                <p className={styles.cardMeta}>
                  No tasks match that search.
                </p>
              )}
            </div>
            {error && <div className={styles.error}>{error}</div>}
            <div>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={tasks.length === 0 || !effectiveSelectedId || busy}
                onClick={() => void handleStart()}
              >
                {busy ? "Starting…" : "Start timer"}
              </button>
            </div>
          </div>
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
