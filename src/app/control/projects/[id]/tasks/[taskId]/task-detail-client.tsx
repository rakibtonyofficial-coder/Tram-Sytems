"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Clock,
  FileText,
  Link2,
  MessageSquare,
  SmilePlus,
} from "lucide-react";
import { formatMinutes } from "@/lib/control/people";
import {
  addSubtaskInline,
  deleteTaskInline,
  getTaskDetailInline,
  startTimerInline,
  stopTimerInline,
} from "../../../../tasks/inline-actions";
import {
  statusMeta,
  type TaskBlock,
  type TaskDetail,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewSubtask,
  type TaskViewTask,
} from "@/types/control/task-view";
import { Avatar, Menu } from "../../../../ui/task-bits";
import {
  CommentsSection,
  DependenciesSection,
  ManualTimeForm,
} from "../../../../ui/task-detail-sections";
import {
  TaskToast,
  makeTempId,
  useTaskState,
} from "../../../../ui/task-list";
import { IconPickerMenu } from "../../../../ui/icon-picker";
import TaskBlockEditor from "../../../../ui/task-block-editor";
import styles from "../../../../ui/task-list.module.css";
import TaskCustomFields from "../../../../ui/task-custom-fields";
import pageStyles from "./task-detail-page.module.css";

/** Plain-words due label for the header summary line. */
function dueInWords(dueDate: string): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(due.getTime())) return `Due ${dueDate}`;
  const diffDays = Math.round(
    (due.getTime() - today.getTime()) / 86400000
  );
  if (diffDays === 0) return "Due today";
  if (diffDays === 1) return "Due tomorrow";
  if (diffDays > 1 && diffDays <= 13) return `Due in ${diffDays} days`;
  if (diffDays === -1) return "Overdue by 1 day";
  if (diffDays < -1) return `Overdue by ${-diffDays} days`;
  return `Due ${due.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(due.getFullYear() !== today.getFullYear()
      ? { year: "numeric" as const }
      : {}),
  })}`;
}

/**
 * The full task page: a Notion-style document on the shared
 * optimistic store (a one-task store). Icon, title, the property
 * list, then the block-editor content and the dependencies /
 * comments / time sections in one centered column — no rail, no
 * cards. Every editor runs through the same inline actions as
 * the modal; the modal itself is untouched.
 */
export default function TaskDetailClient({
  initialTask,
  members,
  currentUserId,
  initialDetail,
}: {
  initialTask: TaskViewTask;
  members: TaskViewMember[];
  currentUserId: string;
  initialDetail: TaskDetail;
}) {
  const router = useRouter();
  const initialTasks = useMemo(() => [initialTask], [initialTask]);
  const state = useTaskState(initialTasks);
  const task = state.tasks.find((item) => item.id === initialTask.id) ??
    initialTask;
  const applyPatch = state.applyPatch;
  const onError = state.showToast;

  const [iconMenuOpen, setIconMenuOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [detail, setDetail] = useState<TaskDetail>(initialDetail);
  const [subtaskDraft, setSubtaskDraft] = useState("");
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

  const myRunning = detail.myRunningEntry;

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
  const stoppedMinutes = detail.loggedMinutes;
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

  // Header summary line: only real fields, empty segments omitted.
  const summarySegments: string[] = [statusMeta(task.status).label];
  if (task.projectName) summarySegments.push(task.projectName);
  if (
    task.dueDate &&
    task.status !== "done" &&
    task.status !== "cancelled"
  ) {
    summarySegments.push(dueInWords(task.dueDate));
  }

  async function commitTitle() {
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === task.title) {
      setTitleDraft(task.title);
      return;
    }
    const ok = await applyPatch(task.id, { title: trimmed });
    if (!ok) setTitleDraft(task.title);
  }

  // Content blocks: the stored blocks win; a task that only has a
  // plain description yet is seeded with one text block (UI-only
  // migrate-on-read — the first block save persists real blocks
  // and re-derives the description from them).
  const initialBlocks = useMemo<TaskBlock[]>(() => {
    if (initialTask.blocks.length > 0) return initialTask.blocks;
    const text = (initialTask.description ?? "").trim();
    return text
      ? [{ id: `seed-${initialTask.id}`, type: "text", text: initialTask.description ?? "" }]
      : [];
  }, [initialTask]);

  async function toggleSubtask(subtask: TaskViewSubtask) {
    const nextStatus: TaskStatusValue =
      subtask.status === "done" ? "todo" : "done";
    await applyPatch(subtask.id, { status: nextStatus });
  }

  async function addSubtask() {
    const title = subtaskDraft.trim();
    if (!title) return;
    setSubtaskDraft("");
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
    state.applyAddSubtask(task.id, temp);
    try {
      const result = await addSubtaskInline(task.id, title);
      if (result.ok) {
        state.applyConfirmSubtask(task.id, tempId, result.subtask);
      } else {
        state.applyRollbackSubtask(task.id, tempId);
        onError(result.error);
        setSubtaskDraft(title);
      }
    } catch {
      state.applyRollbackSubtask(task.id, tempId);
      onError("Could not save. Your change was undone.");
      setSubtaskDraft(title);
    }
  }

  async function deleteSubtask(subtask: TaskViewSubtask) {
    const previous = task.subtasks;
    state.applySubtasks(
      task.id,
      previous.filter((item) => item.id !== subtask.id)
    );
    const result = await deleteTaskInline(subtask.id);
    if (!result.ok) {
      state.applySubtasks(task.id, previous);
      onError(result.error);
    }
  }

  async function startTimer() {
    setTimerBusy(true);
    const result = await startTimerInline(task.id);
    setTimerBusy(false);
    if (result.ok) {
      const running = {
        id: result.entry.id,
        userId: currentUserId,
        startedAt: result.entry.startedAt,
      };
      setDetail((current) => ({ ...current, myRunningEntry: running }));
      state.applyTime(task.id, stoppedMinutes, running);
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
      setDetail((current) => ({
        ...current,
        loggedMinutes: nextStopped,
        myRunningEntry: null,
      }));
      state.applyTime(task.id, nextStopped, null);
      const refreshed = await getTaskDetailInline(task.id);
      if (refreshed.ok && taskIdRef.current === task.id) {
        setDetail(refreshed.detail);
      }
    } else {
      onError(result.error);
    }
  }

  async function deleteTask() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const result = await deleteTaskInline(task.id);
    if (result.ok) {
      router.push(`/control/projects/${task.projectId}`);
    } else {
      onError(result.error);
      setConfirmDelete(false);
    }
  }

  return (
    <div className={`${styles.pageDetail} ${pageStyles.detailFrame}`}>
      <div className={pageStyles.contextBar}>
        <div className={pageStyles.breadcrumbs}>
          <Link href={`/control/projects/${task.projectId}`} className={pageStyles.crumbProject}>{task.projectName ?? "Project"}</Link>
          <ChevronRight size={14} />
          <span>Task</span>
          <span className={pageStyles.taskCode}>#{task.id.slice(0, 6).toUpperCase()}</span>
        </div>
        <div className={pageStyles.contextActions}>
          <span className={pageStyles.savedState}>Edits save automatically</span>
          <Link href="/control/tasks" className={pageStyles.backLink}>My tasks</Link>
        </div>
      </div>

      <div className={pageStyles.detailMain}>
        <div className={pageStyles.cover} aria-hidden />
        <div className={pageStyles.iconRow}>
          <span className={styles.menuWrap}>
            <button
              type="button"
              className={pageStyles.iconSlot}
              onClick={() => setIconMenuOpen((open) => !open)}
              aria-label={task.icon ? "Change task icon" : "Add a task icon"}
              aria-expanded={iconMenuOpen}
              title={task.icon ? "Change icon" : "Add icon"}
            >
              {task.icon ?? (
                <SmilePlus size={30} className={pageStyles.iconPlaceholder} />
              )}
            </button>
            <Menu open={iconMenuOpen} onClose={() => setIconMenuOpen(false)}>
              <IconPickerMenu
                value={task.icon}
                onPick={(icon) => {
                  setIconMenuOpen(false);
                  void applyPatch(task.id, { icon });
                }}
              />
            </Menu>
          </span>
        </div>
        <textarea
          className={`${styles.modalTitle} ${pageStyles.detailTitle}`}
          value={titleDraft}
          rows={1}
          onChange={(event) => setTitleDraft(event.target.value)}
          onBlur={() => void commitTitle()}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLTextAreaElement).blur(); } }}
          aria-label="Task title"
        />
        <p className={pageStyles.summaryLine}>
          {summarySegments.join(" · ")}
        </p>

        <TaskCustomFields
          taskId={task.id}
          taskTypeId={task.taskTypeId}
          values={task.customFieldValues}
          task={task}
          members={members}
          showCoreProperties
          applyPatch={applyPatch}
        />

        <section className={`${pageStyles.contentSection} ${pageStyles.contentDivider}`}>
          <div className={pageStyles.sectionHeading}>
            <div className={pageStyles.sectionIcon}><FileText size={17} /></div>
            <div><h2>Content</h2><p>Brief, notes and checklists — hover a row for + and drag controls; blocks autosave</p></div>
          </div>
          <TaskBlockEditor
            key={task.id}
            taskId={task.id}
            initialBlocks={initialBlocks}
            onError={onError}
          />
        </section>

        <section className={pageStyles.contentSection}>
          <div className={pageStyles.sectionHeading}>
            <div className={pageStyles.sectionIcon}><Check size={16} /></div>
            <div><h2>Subtasks</h2><p>Break this task into manageable steps</p></div>
            {task.subtasks.length > 0 && <span className={pageStyles.progressCount}>{subtaskDone}/{task.subtasks.length} complete</span>}
          </div>
          {task.subtasks.length > 0 && <div className={pageStyles.progressTrack}><div className={styles.progressFill} style={{ width: `${subtaskPct}%` }} /></div>}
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
                <Link
                  href={`/control/projects/${task.projectId}/tasks/${subtask.id}`}
                  className={`${styles.modalSubTitle} ${subtask.status === "done" ? styles.modalSubTitleDone : ""}`}
                  title={`Open ${subtask.title}`}
                >
                  {subtask.title}
                </Link>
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
              <span style={{ color: "var(--tc-subtle)", fontSize: 15 }}>+</span>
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
        </section>

        <section className={pageStyles.contentSection}>
          <div className={pageStyles.sectionHeading}>
            <div className={pageStyles.sectionIcon}><Link2 size={17} /></div>
            <div><h2>Dependencies</h2></div>
          </div>
          <DependenciesSection
            key={`deps-${task.id}`}
            taskId={task.id}
            initial={{
              blockedBy: detail.blockedBy,
              blocking: detail.blocking,
              candidates: detail.dependencyCandidates,
            }}
            onChange={(next, openCount) => {
              setDetail((current) => ({
                ...current,
                blockedBy: next.blockedBy,
                blocking: next.blocking,
                dependencyCandidates: next.candidates,
              }));
              state.applyBlockerCount(task.id, openCount);
            }}
            onError={onError}
          />
        </section>

        <section className={`${pageStyles.contentSection} ${pageStyles.inlineComments}`}>
          <div className={pageStyles.sectionHeading}><div className={pageStyles.sectionIcon}><MessageSquare size={17} /></div><div><h2>Comments</h2></div><span className={pageStyles.progressCount}>{detail.comments.length} updates</span></div>
          <div className={styles.notionComments}>
            <CommentsSection
              key={task.id}
              taskId={task.id}
              currentUserId={currentUserId}
              currentUserName={memberName(currentUserId)}
              initialComments={detail.comments}
              onError={onError}
            />
          </div>
        </section>

        <section className={pageStyles.contentSection}>
          <div className={pageStyles.sectionHeading}>
            <div className={pageStyles.sectionIcon}><Clock size={17} /></div>
            <div><h2>Time tracked</h2></div>
            <span className={pageStyles.progressCount}>
              Logged {formatMinutes(stoppedMinutes)}
              {task.estimateMinutes
                ? ` of ${formatMinutes(task.estimateMinutes)} estimated`
                : ""}
            </span>
          </div>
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
          {detail.entries.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {detail.entries.slice(0, 8).map((entry) => (
                <p
                  key={entry.id}
                  className={styles.muted}
                  style={{ margin: "3px 0", fontSize: 12 }}
                >
                  {entry.minutes == null
                    ? "Timer running…"
                    : formatMinutes(entry.minutes)}{" "}
                  · {entry.userName} · {entry.loggedOn}
                  {entry.note ? ` · ${entry.note}` : ""}
                </p>
              ))}
            </div>
          )}
          <ManualTimeForm
            taskId={task.id}
            onError={onError}
            onLogged={(entry) => {
              const nextStopped = stoppedMinutes + (entry.minutes ?? 0);
              setDetail((current) => ({
                ...current,
                loggedMinutes: nextStopped,
                entries: [entry, ...current.entries],
              }));
              state.applyTime(task.id, nextStopped, task.runningEntry);
            }}
          />
          {task.completedAt && (
            <p className={styles.muted} style={{ marginTop: 10 }}>
              Completed {task.completedAt.slice(0, 10)}
            </p>
          )}
        </section>

        <div className={pageStyles.deleteZone}>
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
      </div>
      <TaskToast message={state.toast} />
    </div>
  );
}
