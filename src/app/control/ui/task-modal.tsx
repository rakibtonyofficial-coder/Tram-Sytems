"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatMinutes } from "@/lib/control/people";
import {
  addSubtaskInline,
  deleteTaskInline,
  duplicateTaskInline,
  getTaskDetailInline,
  startTimerInline,
  stopTimerInline,
  updateTaskInline,
  type TaskDetail,
} from "../tasks/inline-actions";
import {
  PRIORITY_META,
  type TaskPatch,
  type TaskRunningEntry,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewSubtask,
  type TaskViewTask,
} from "@/types/control/task-view";
import {
  Avatar,
  DatePickerMenu,
  Menu,
  PriorityFlag,
  StatusPickerMenu,
  StatusPill,
  dueLabel,
  useToday,
} from "./task-bits";
import {
  CommentsSection,
  DependenciesSection,
  ManualTimeForm,
} from "./task-detail-sections";
import { makeTempId } from "./task-list";
import styles from "./task-list.module.css";
import TaskCustomFields from "./task-custom-fields";
import TaskDescriptionEditor from "./task-description-editor";

export type TaskModalProps = {
  task: TaskViewTask;
  members: TaskViewMember[];
  currentUserId: string;
  onClose: () => void;
  /** Optimistically patch a task (or subtask); resolves false when reverted. */
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
  applySubtasks: (taskId: string, subtasks: TaskViewSubtask[]) => void;
  /** Optimistic subtask create: insert temp row, confirm with the
   *  server row, or roll back — same contract as the list quick-add. */
  applyAddSubtask: (taskId: string, subtask: TaskViewSubtask) => void;
  applyConfirmSubtask: (
    taskId: string,
    tempId: string,
    subtask: TaskViewSubtask
  ) => void;
  applyRollbackSubtask: (taskId: string, tempId: string) => void;
  applyTime: (
    taskId: string,
    loggedMinutes: number,
    runningEntry: TaskRunningEntry | null
  ) => void;
  /** Dependency edges changed: sync the store's blocked badge count. */
  applyBlockerCount: (taskId: string, count: number) => void;
  /** A task was created from this one (duplicate): add it to the store. */
  applyAddTask: (task: TaskViewTask) => void;
  applyDelete: (taskId: string) => void;
  onError: (message: string) => void;
};

type MenuKind =
  | "status"
  | "assignee"
  | "priority"
  | "due"
  | "start"
  | "estimate"
  | "more"
  | null;

export default function TaskModal({
  task,
  members,
  currentUserId,
  onClose,
  applyPatch,
  applySubtasks,
  applyAddSubtask,
  applyConfirmSubtask,
  applyRollbackSubtask,
  applyTime,
  applyBlockerCount,
  applyAddTask,
  applyDelete,
  onError,
}: TaskModalProps) {
  const [menu, setMenu] = useState<MenuKind>(null);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [descDraft, setDescDraft] = useState(task.description ?? "");
  const [descSaved, setDescSaved] = useState(false);
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [estimateDraft, setEstimateDraft] = useState(
    task.estimateMinutes != null ? String(task.estimateMinutes) : ""
  );
  const [timerBusy, setTimerBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const taskIdRef = useRef(task.id);

  useEffect(() => {
    taskIdRef.current = task.id;
  }, [task.id]);

  const memberName = useCallback(
    (userId: string | null) =>
      userId
        ? (members.find((member) => member.id === userId)?.name ??
          "Team member")
        : "Unassigned",
    [members]
  );

  // Switching to a different task resets the drafts (render-phase
  // adjustment, the React-endorsed pattern for prop-driven resets).
  const [openTaskId, setOpenTaskId] = useState(task.id);
  if (openTaskId !== task.id) {
    setOpenTaskId(task.id);
    setDetail(null);
    setTitleDraft(task.title);
    setDescDraft(task.description ?? "");
    setEstimateDraft(
      task.estimateMinutes != null ? String(task.estimateMinutes) : ""
    );
    setConfirmDelete(false);
    setSubtaskDraft("");
  }

  // Load comments + time entries when the modal opens (or switches task).
  useEffect(() => {
    let cancelled = false;
    void getTaskDetailInline(task.id).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        // Keep any comments posted while this fetch was in flight —
        // the fetched thread may predate them.
        setDetail((current) => {
          if (!current) return result.detail;
          const fetchedIds = new Set(
            result.detail.comments.map((comment) => comment.id)
          );
          const extras = current.comments.filter(
            (comment) => !fetchedIds.has(comment.id)
          );
          return extras.length > 0
            ? {
                ...result.detail,
                comments: [...result.detail.comments, ...extras],
              }
            : result.detail;
        });
        const running = result.detail.myRunningEntry
          ? {
              id: result.detail.myRunningEntry.id,
              userId: currentUserId,
              startedAt: result.detail.myRunningEntry.startedAt,
            }
          : task.runningEntry;
        applyTime(task.id, result.detail.loggedMinutes, running);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // Escape closes; body scroll locks while open.
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const myRunning = detail?.myRunningEntry ?? null;

  // Tick while a timer runs so the elapsed figure moves (the clock
  // lives in state — no impure calls during render).
  useEffect(() => {
    if (!myRunning) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [myRunning]);

  const runningElapsed =
    myRunning && nowMs > 0
      ? Math.max(
          0,
          Math.floor((nowMs - new Date(myRunning.startedAt).getTime()) / 60000)
        )
      : 0;
  const stoppedMinutes = detail?.loggedMinutes ?? task.loggedMinutes;
  const totalMinutes = stoppedMinutes + runningElapsed;
  const otherRunning =
    task.runningEntry && task.runningEntry.userId !== currentUserId
      ? task.runningEntry
      : null;

  const subtaskDone = task.subtasks.filter((s) => s.status === "done").length;
  const subtaskPct =
    task.subtasks.length > 0
      ? Math.round((subtaskDone / task.subtasks.length) * 100)
      : 0;

  async function commitTitle() {
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === task.title) {
      setTitleDraft(task.title);
      return;
    }
    const ok = await applyPatch(task.id, { title: trimmed });
    if (!ok) setTitleDraft(task.title);
  }

  async function commitDescription() {
    if (descDraft === (task.description ?? "")) return;
    const ok = await applyPatch(task.id, {
      description: descDraft.trim() ? descDraft : null,
    });
    if (ok) {
      setDescSaved(true);
      setTimeout(() => setDescSaved(false), 1800);
    }
  }

  async function toggleSubtask(subtask: TaskViewSubtask) {
    const nextStatus: TaskStatusValue =
      subtask.status === "done" ? "todo" : "done";
    const previous = task.subtasks;
    applySubtasks(
      task.id,
      previous.map((item) =>
        item.id === subtask.id ? { ...item, status: nextStatus } : item
      )
    );
    const result = await updateTaskInline(subtask.id, { status: nextStatus });
    if (!result.ok) {
      applySubtasks(task.id, previous);
      onError(result.error);
    }
  }

  async function addSubtask() {
    const title = subtaskDraft.trim();
    if (!title) return;
    setSubtaskDraft("");
    // Optimistic: the temp subtask renders (and counts toward the
    // progress bar) in this same render; the server row replaces it,
    // or it is rolled back with the draft restored on failure.
    const tempId = makeTempId("subtask");
    const temp: TaskViewSubtask = {
      id: tempId,
      parentId: task.id,
      title,
      status: "todo",
      priority: "medium",
      assignedTo: null,
      dueDate: null,
      estimateMinutes: null,
      createdAt: new Date().toISOString(),
    };
    applyAddSubtask(task.id, temp);
    try {
      const result = await addSubtaskInline(task.id, title);
      if (result.ok) {
        applyConfirmSubtask(task.id, tempId, result.subtask);
      } else {
        applyRollbackSubtask(task.id, tempId);
        onError(result.error);
        setSubtaskDraft(title);
      }
    } catch {
      applyRollbackSubtask(task.id, tempId);
      onError("Could not save. Your change was undone.");
      setSubtaskDraft(title);
    }
  }

  async function deleteSubtask(subtask: TaskViewSubtask) {
    const previous = task.subtasks;
    applySubtasks(
      task.id,
      previous.filter((item) => item.id !== subtask.id)
    );
    const result = await deleteTaskInline(subtask.id);
    if (!result.ok) {
      applySubtasks(task.id, previous);
      onError(result.error);
    }
  }

  async function duplicateTask() {
    setMenu(null);
    const result = await duplicateTaskInline(task.id);
    if (result.ok) {
      applyAddTask(result.task);
      onError("Task duplicated — the copy is in the list.");
    } else {
      onError(result.error);
    }
  }

  async function startTimer() {
    setTimerBusy(true);
    const result = await startTimerInline(task.id);
    setTimerBusy(false);
    if (result.ok) {
      const running: TaskRunningEntry = {
        id: result.entry.id,
        userId: currentUserId,
        startedAt: result.entry.startedAt,
      };
      setDetail((current) =>
        current ? { ...current, myRunningEntry: running } : current
      );
      applyTime(task.id, stoppedMinutes, running);
    } else {
      onError(result.error);
    }
  }

  async function stopTimer() {
    if (!myRunning) return;
    setTimerBusy(true);
    const result = await stopTimerInline(myRunning.id);
    setTimerBusy(false);
    if (result.ok) {
      const nextStopped = stoppedMinutes + result.minutes;
      setDetail((current) =>
        current
          ? { ...current, loggedMinutes: nextStopped, myRunningEntry: null }
          : current
      );
      applyTime(task.id, nextStopped, null);
      // Refresh entries so the stopped timer shows in the list.
      const refreshed = await getTaskDetailInline(task.id);
      if (refreshed.ok && taskIdRef.current === task.id) {
        setDetail(refreshed.detail);
      }
    } else {
      onError(result.error);
    }
  }

  async function commitEstimate(value: number | null) {
    setMenu(null);
    if (value === task.estimateMinutes) return;
    await applyPatch(task.id, { estimate_minutes: value });
  }

  async function deleteTask() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const result = await deleteTaskInline(task.id);
    if (result.ok) {
      applyDelete(task.id);
      onClose();
    } else {
      onError(result.error);
      setConfirmDelete(false);
    }
  }

  const today = useToday();

  return (
    <div className={styles.modalOverlay}>
      <div
        className={styles.modalBackdrop}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={styles.modalPanel}
        role="dialog"
        aria-modal="true"
        aria-label={task.title}
      >
        <header className={styles.modalHead}>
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
          {task.projectName && (
            <span className={styles.muted}>{task.projectName}</span>
          )}
          <span className={styles.modalHeadSpacer} />
          <span className={styles.menuWrap}>
            <button
              type="button"
              className={styles.modalClose}
              onClick={() => setMenu(menu === "more" ? null : "more")}
              aria-label="More task actions"
              aria-expanded={menu === "more"}
            >
              ⋯
            </button>
            <Menu open={menu === "more"} onClose={() => setMenu(null)} align="right">
              <button
                type="button"
                className={styles.menuItem}
                onClick={() => void duplicateTask()}
              >
                Duplicate task
              </button>
              <button
                type="button"
                className={styles.menuItem}
                onClick={() => {
                  setMenu(null);
                  void deleteTask();
                }}
              >
                {confirmDelete ? "Click again to delete" : "Delete task"}
              </button>
            </Menu>
          </span>
          <Link
            href={`/control/projects/${task.projectId}/tasks/${task.id}`}
            className={styles.modalLink}
          >
            Open full page ↗
          </Link>
          <button
            type="button"
            className={styles.modalClose}
            onClick={onClose}
            aria-label="Close task"
          >
            ✕
          </button>
        </header>

        <div className={styles.modalBody}>
          <div className={styles.modalMain}>
            <textarea
              className={styles.modalTitle}
              value={titleDraft}
              rows={1}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  (event.target as HTMLTextAreaElement).blur();
                }
              }}
              aria-label="Task title"
            />

            <p className={styles.modalSectionLabel}>
              Description
              {descSaved && <span className={styles.saveHint}>Saved ✓</span>}
            </p>
            <TaskDescriptionEditor
              key={task.id}
              value={descDraft}
              onChange={setDescDraft}
              onBlur={() => void commitDescription()}
              onCommit={(value) => void applyPatch(task.id, { description: value.trim() ? value : null })}
            />

          <TaskCustomFields
            taskId={task.id}
            taskTypeId={task.taskTypeId}
            values={task.customFieldValues}
            task={task}
            members={members}
            applyPatch={applyPatch}
          />

            <p className={styles.modalSectionLabel}>
              Subtasks
              {task.subtasks.length > 0 && (
                <span className={styles.saveHint}>
                  {subtaskDone}/{task.subtasks.length} · {subtaskPct}%
                </span>
              )}
            </p>
            {task.subtasks.length > 0 && (
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${subtaskPct}%` }}
                />
              </div>
            )}
            <div>
              {task.subtasks.map((subtask) => (
                <div key={subtask.id} className={styles.modalSubRow}>
                  <button
                    type="button"
                    className={`${styles.check} ${subtask.status === "done" ? styles.checkDone : ""}`}
                    onClick={() => void toggleSubtask(subtask)}
                    aria-label={
                      subtask.status === "done"
                        ? "Reopen subtask"
                        : "Complete subtask"
                    }
                  >
                    ✓
                  </button>
                  <span
                    className={`${styles.modalSubTitle} ${subtask.status === "done" ? styles.modalSubTitleDone : ""}`}
                  >
                    {subtask.title}
                  </span>
                  {subtask.assignedTo && (
                    <Avatar
                      userId={subtask.assignedTo}
                      name={memberName(subtask.assignedTo)}
                      size={20}
                    />
                  )}
                  <button
                    type="button"
                    className={styles.subDelete}
                    onClick={() => void deleteSubtask(subtask)}
                    aria-label={`Delete subtask ${subtask.title}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className={styles.modalSubRow}>
                <span style={{ color: "var(--tc-subtle)", fontSize: 15 }}>
                  +
                </span>
                <input
                  className={styles.modalAddInput}
                  value={subtaskDraft}
                  placeholder="Add a subtask and press Enter"
                  onChange={(event) => setSubtaskDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void addSubtask();
                    }
                  }}
                />
              </div>
            </div>

            <p className={styles.modalSectionLabel}>Comments</p>
            {detail === null ? (
              <p className={styles.loadingNote}>Loading comments…</p>
            ) : (
              <CommentsSection
                key={task.id}
                taskId={task.id}
                currentUserId={currentUserId}
                currentUserName={memberName(currentUserId)}
                initialComments={detail.comments}
                onError={onError}
              />
            )}
          </div>

          <aside className={styles.modalRail}>
            <div>
                <p className={styles.railLabel}>People</p>
              <span className={styles.menuWrap}>
                <button
                  type="button"
                  className={styles.railBtn}
                  onClick={() =>
                    setMenu(menu === "assignee" ? null : "assignee")
                  }
                >
                  {task.assignedTo ? (
                    <>
                      <Avatar
                        userId={task.assignedTo}
                        name={memberName(task.assignedTo)}
                        size={22}
                      />
                      {memberName(task.assignedTo)}
                    </>
                  ) : (
                    <>
                      <span className={styles.avatarEmpty}>?</span>
                      Unassigned
                    </>
                  )}
                </button>
                <Menu open={menu === "assignee"} onClose={() => setMenu(null)}>
                  <p className={styles.menuLabel}>Assign to</p>
                  <button
                    type="button"
                    className={`${styles.menuItem} ${!task.assignedTo ? styles.menuItemCurrent : ""}`}
                    onClick={() => {
                      setMenu(null);
                      void applyPatch(task.id, { assigned_to: null });
                    }}
                  >
                    <span className={styles.avatarEmpty}>?</span>
                    Unassigned
                    {!task.assignedTo && (
                      <span className={styles.menuCheck}>✓</span>
                    )}
                  </button>
                  {members.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className={`${styles.menuItem} ${task.assignedTo === member.id ? styles.menuItemCurrent : ""}`}
                      onClick={() => {
                        setMenu(null);
                        void applyPatch(task.id, { assigned_to: member.id });
                      }}
                    >
                      <Avatar userId={member.id} name={member.name} size={20} />
                      {member.name}
                      {member.id === currentUserId ? " (you)" : ""}
                      {task.assignedTo === member.id && (
                        <span className={styles.menuCheck}>✓</span>
                      )}
                    </button>
                  ))}
                </Menu>
              </span>
            </div>

            <div>
              <p className={styles.railLabel}>Priority</p>
              <span className={styles.menuWrap}>
                <button
                  type="button"
                  className={styles.railBtn}
                  onClick={() =>
                    setMenu(menu === "priority" ? null : "priority")
                  }
                >
                  <PriorityFlag priority={task.priority} />
                  {PRIORITY_META.find((meta) => meta.value === task.priority)
                    ?.label ?? task.priority}
                </button>
                <Menu open={menu === "priority"} onClose={() => setMenu(null)}>
                  <p className={styles.menuLabel}>Priority</p>
                  {PRIORITY_META.map((meta) => (
                    <button
                      key={meta.value}
                      type="button"
                      className={`${styles.menuItem} ${task.priority === meta.value ? styles.menuItemCurrent : ""}`}
                      onClick={() => {
                        setMenu(null);
                        void applyPatch(task.id, { priority: meta.value });
                      }}
                    >
                      <PriorityFlag priority={meta.value} />
                      {meta.label}
                      {task.priority === meta.value && (
                        <span className={styles.menuCheck}>✓</span>
                      )}
                    </button>
                  ))}
                </Menu>
              </span>
            </div>

            <div>
              <p className={styles.railLabel}>Due date</p>
              <span className={styles.menuWrap}>
                <button
                  type="button"
                  className={styles.railBtn}
                  onClick={() => setMenu(menu === "due" ? null : "due")}
                >
                  {task.dueDate ? (
                    <span
                      className={
                        task.dueDate < today && task.status !== "done"
                          ? styles.dueOverdue
                          : undefined
                      }
                    >
                      {dueLabel(task.dueDate, today)}
                    </span>
                  ) : (
                    <span className={styles.muted}>No due date</span>
                  )}
                </button>
                <Menu open={menu === "due"} onClose={() => setMenu(null)}>
                  <div className={styles.menuPad}>
                    <input
                      type="date"
                      className={styles.menuInput}
                      value={task.dueDate ?? ""}
                      onChange={(event) => {
                        setMenu(null);
                        void applyPatch(task.id, {
                          due_date: event.target.value || null,
                        });
                      }}
                    />
                    <div className={styles.menuRow}>
                      <button
                        type="button"
                        className={styles.chipBtn}
                        onClick={() => {
                          setMenu(null);
                          void applyPatch(task.id, { due_date: today });
                        }}
                      >
                        Today
                      </button>
                      {task.dueDate && (
                        <button
                          type="button"
                          className={styles.chipBtn}
                          onClick={() => {
                            setMenu(null);
                            void applyPatch(task.id, { due_date: null });
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </Menu>
              </span>
            </div>

            <div>
              <p className={styles.railLabel}>Start date</p>
              <span className={styles.menuWrap}>
                <button
                  type="button"
                  className={styles.railBtn}
                  onClick={() => setMenu(menu === "start" ? null : "start")}
                >
                  {task.startDate ? (
                    dueLabel(task.startDate, today)
                  ) : (
                    <span className={styles.muted}>No start date</span>
                  )}
                </button>
                <Menu open={menu === "start"} onClose={() => setMenu(null)}>
                  <DatePickerMenu
                    label="Start date"
                    value={task.startDate}
                    onPick={(date) => {
                      setMenu(null);
                      void applyPatch(task.id, { start_date: date });
                    }}
                  />
                </Menu>
              </span>
            </div>

            <div>
              <p className={styles.railLabel}>Estimate</p>
              <span className={styles.menuWrap}>
                <button
                  type="button"
                  className={styles.railBtn}
                  onClick={() =>
                    setMenu(menu === "estimate" ? null : "estimate")
                  }
                >
                  {task.estimateMinutes != null && task.estimateMinutes > 0 ? (
                    formatMinutes(task.estimateMinutes)
                  ) : (
                    <span className={styles.muted}>No estimate</span>
                  )}
                </button>
                <Menu
                  open={menu === "estimate"}
                  onClose={() => setMenu(null)}
                  align="right"
                >
                  <div className={styles.menuPad}>
                    <label className={styles.menuLabel} htmlFor="modal-est">
                      Minutes
                    </label>
                    <input
                      id="modal-est"
                      type="number"
                      min="0"
                      step="15"
                      className={styles.menuInput}
                      value={estimateDraft}
                      onChange={(event) => setEstimateDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          const parsed = Number.parseInt(estimateDraft, 10);
                          void commitEstimate(
                            Number.isFinite(parsed) && parsed >= 0
                              ? parsed
                              : null
                          );
                        }
                      }}
                    />
                    <div className={styles.menuRow}>
                      {[30, 60, 120, 240, 480].map((minutes) => (
                        <button
                          key={minutes}
                          type="button"
                          className={styles.chipBtn}
                          onClick={() => void commitEstimate(minutes)}
                        >
                          {formatMinutes(minutes)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={styles.chipBtn}
                        onClick={() => void commitEstimate(null)}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </Menu>
              </span>
            </div>

            <div>
              <p className={styles.railLabel}>Time tracked</p>
              <p className={styles.railValue}>
                {myRunning ? (
                  <>
                    <span className={styles.timerLive}>
                      ● {formatMinutes(totalMinutes)}
                    </span>
                    <span className={styles.muted}>timer running</span>
                  </>
                ) : (
                  formatMinutes(totalMinutes)
                )}
              </p>
              {otherRunning && (
                <p className={styles.muted} style={{ marginTop: 4 }}>
                  {memberName(otherRunning.userId)} has a timer running on
                  this task.
                </p>
              )}
              <div style={{ marginTop: 8 }}>
                {myRunning ? (
                  <button
                    type="button"
                    className={`${styles.timerBtn} ${styles.timerBtnStop}`}
                    disabled={timerBusy}
                    onClick={() => void stopTimer()}
                  >
                    ■ Stop timer
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.timerBtn}
                    disabled={timerBusy}
                    onClick={() => void startTimer()}
                  >
                    ▶ Start timer
                  </button>
                )}
              </div>
              {detail && detail.entries.length > 0 && (
                <div style={{ marginTop: 10 }}>
                  {detail.entries.slice(0, 5).map((entry) => (
                    <p
                      key={entry.id}
                      className={styles.muted}
                      style={{ margin: "3px 0", fontSize: 12 }}
                    >
                      {entry.minutes == null
                        ? "Timer running…"
                        : formatMinutes(entry.minutes)}{" "}
                      · {entry.userName} · {entry.loggedOn}
                    </p>
                  ))}
                </div>
              )}
              <ManualTimeForm
                taskId={task.id}
                onError={onError}
                onLogged={(entry) => {
                  const nextStopped = stoppedMinutes + (entry.minutes ?? 0);
                  setDetail((current) =>
                    current
                      ? {
                          ...current,
                          loggedMinutes: nextStopped,
                          entries: [entry, ...current.entries],
                        }
                      : current
                  );
                  applyTime(task.id, nextStopped, task.runningEntry);
                }}
              />
            </div>

            <div>
              <p className={styles.railLabel}>Blocked by</p>
              {detail === null ? (
                <p className={styles.loadingNote}>Loading…</p>
              ) : (
                <DependenciesSection
                  key={`deps-${task.id}`}
                  taskId={task.id}
                  initial={{
                    blockedBy: detail.blockedBy,
                    blocking: detail.blocking,
                    candidates: detail.dependencyCandidates,
                  }}
                  onChange={(next, openCount) => {
                    setDetail((current) =>
                      current
                        ? {
                            ...current,
                            blockedBy: next.blockedBy,
                            blocking: next.blocking,
                            dependencyCandidates: next.candidates,
                          }
                        : current
                    );
                    applyBlockerCount(task.id, openCount);
                  }}
                  onError={onError}
                />
              )}
            </div>

            <div>
              <p className={styles.railLabel}>Details</p>
              <p className={styles.muted} style={{ margin: "2px 0" }}>
                Created {task.createdAt.slice(0, 10)}
              </p>
              {task.completedAt && (
                <p className={styles.muted} style={{ margin: "2px 0" }}>
                  Completed {task.completedAt.slice(0, 10)}
                </p>
              )}
              <p className={styles.muted} style={{ margin: "2px 0" }}>
                Logged {formatMinutes(stoppedMinutes)}
                {task.estimateMinutes
                  ? ` of ${formatMinutes(task.estimateMinutes)} estimated`
                  : ""}
              </p>
            </div>

            <div style={{ marginTop: "auto" }}>
              <button
                type="button"
                className={styles.deleteBtn}
                onClick={() => void deleteTask()}
              >
                {confirmDelete
                  ? "Click again to delete this task"
                  : "Delete task"}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
