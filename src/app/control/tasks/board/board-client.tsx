"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { formatMinutes } from "@/lib/control/people";
import {
  BOARD_STATUS_VALUES,
  statusMeta,
  type TaskStatusValue,
  type TaskViewMember,
  type TaskViewTask,
} from "@/types/control/task-view";
import {
  Avatar,
  BlockedBadge,
  PriorityFlag,
  confirmCompleteDespiteBlockers,
  dueLabel,
  isOverdue,
  todayStr,
} from "../../ui/task-bits";
import TaskModal from "../../ui/task-modal";
import {
  TaskToast,
  makeTempId,
  useTaskState,
} from "../../ui/task-list";
import { quickAddTaskInline } from "../inline-actions";
import {
  TaskToolbar,
  createTaskViewControls,
  filterTaskList,
  type TaskViewControls,
} from "../../ui/task-toolbar";
import kit from "../../ui/ui.module.css";
import styles from "../../ui/task-list.module.css";

/**
 * Cross-project task board over the shared optimistic task store.
 * Cards are compact ClickUp-style (flag, avatar, due chip, subtask
 * progress, estimate); dragging changes status, a plain click opens
 * the task modal (the dragInProgress ref keeps the two apart, the
 * same pattern the pipeline board uses).
 */
export type BoardProjectOption = { id: string; name: string };

/**
 * Per-column "+ Add" footer: title input (+ a project select on this
 * cross-project board, mirroring the My Work quick-add row in
 * ui/task-list.tsx — a new task must pick its project, defaulting to
 * the board's project filter when there is one). Enter submits; the
 * parent inserts the task optimistically and this row restores the
 * typed title when the create is rolled back.
 */
function BoardColumnAdd({
  status,
  projects,
  defaultProjectId,
  onAdd,
}: {
  status: TaskStatusValue;
  projects: BoardProjectOption[];
  defaultProjectId?: string;
  onAdd: (
    status: TaskStatusValue,
    title: string,
    projectId: string
  ) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(
    defaultProjectId ?? projects[0]?.id ?? ""
  );
  const hasProjects = projects.length > 0;

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (!projectId) return;
    setTitle("");
    void onAdd(status, trimmed, projectId).then((ok) => {
      if (!ok) setTitle(trimmed);
    });
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        borderTop: "1px solid #E6DCCB",
        paddingTop: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ color: "var(--tc-subtle)", fontSize: 15 }}>+</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={
            hasProjects ? "Add a task…" : "Create a project first"
          }
          disabled={!hasProjects}
          aria-label={`Add a task in ${status}`}
          style={{
            flex: 1,
            minWidth: 0,
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--tc-text)",
            font: "inherit",
            fontSize: 13,
            padding: "4px 2px",
          }}
        />
      </div>
      {hasProjects && (
        <select
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          aria-label="Project for the new task"
          className={styles.quickAddSelect}
          style={{ maxWidth: "100%", width: "100%" }}
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export default function TaskBoard({
  initialTasks,
  members,
  currentUserId,
  projects: projectsProp,
  projectFilter,
}: {
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
  /** Project choices for the column quick-adds. The board page should
   *  pass its full project list + active filter; when it does not, the
   *  choices fall back to the projects present among the tasks. */
  projects?: BoardProjectOption[];
  projectFilter?: string;
}) {
  const router = useRouter();
  const state = useTaskState(initialTasks);
  const { tasks } = state;
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatusValue | null>(
    null
  );
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const [controls, setControls] = useState<TaskViewControls>(() =>
    createTaskViewControls()
  );
  const [cancelledExpanded, setCancelledExpanded] = useState(false);
  const dragInProgress = useRef(false);
  const today = todayStr();

  const memberName = (userId: string | null) =>
    userId
      ? (members.find((member) => member.id === userId)?.name ?? "Team member")
      : null;

  const modalTask = modalTaskId
    ? (tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  // The board honours the toolbar's search + filters; the columns
  // themselves stay status-based.
  const visibleTasks = filterTaskList(tasks, controls, currentUserId, today);
  const tasksByStatus = new Map<TaskStatusValue, TaskViewTask[]>();
  for (const status of BOARD_STATUS_VALUES) tasksByStatus.set(status, []);
  for (const task of visibleTasks) {
    tasksByStatus.get(task.status as TaskStatusValue)?.push(task);
  }
  // Cancelled is not a BOARD_STATUS_VALUES column: it renders as a
  // collapsed strip at the board's right edge (below) instead.
  const cancelledTasks = visibleTasks.filter(
    (task) => task.status === "cancelled"
  );

  // Quick-add project choices: the page's list when supplied, else
  // the distinct projects among the tasks on this board.
  const projectOptions: BoardProjectOption[] =
    projectsProp ??
    (() => {
      const byId = new Map<string, string>();
      for (const task of tasks) {
        if (!byId.has(task.projectId)) {
          byId.set(task.projectId, task.projectName ?? "Project");
        }
      }
      return [...byId.entries()].map(([id, name]) => ({ id, name }));
    })();

  /** Optimistic column quick-add, mirroring the list's QuickAddRow:
   *  temp row in the shared store at once, swapped for the server row
   *  on success, rolled back (title restored by the caller) on failure.
   *  Like the My Work quick-add, the new task is assigned to its creator. */
  async function handleQuickAdd(
    status: TaskStatusValue,
    title: string,
    projectId: string
  ): Promise<boolean> {
    const tempId = makeTempId("task");
    const now = new Date().toISOString();
    const temp: TaskViewTask = {
      id: tempId,
      projectId,
      projectName:
        projectOptions.find((project) => project.id === projectId)?.name ??
        null,
      title,
      description: null,
      status,
      priority: "medium",
      assignedTo: currentUserId,
      createdBy: currentUserId,
      startDate: null,
      dueDate: null,
      estimateMinutes: null,
      position: 0,
      createdAt: now,
      completedAt: null,
      openBlockerCount: 0,
      loggedMinutes: 0,
      runningEntry: null,
      subtasks: [],
    };
    state.applyOptimisticAdd(temp);
    try {
      const result = await quickAddTaskInline(projectId, title, status, {
        assignToMe: true,
      });
      if (result.ok) {
        state.applyConfirmAdd(tempId, result.task);
        return true;
      }
      state.applyRollbackAdd(tempId);
      state.showToast(result.error);
      return false;
    } catch {
      state.applyRollbackAdd(tempId);
      state.showToast("Could not save. Your change was undone.");
      return false;
    }
  }

  function handleDragStart(event: DragEvent<HTMLElement>, taskId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", taskId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
    setTimeout(() => {
      dragInProgress.current = false;
    }, 60);
  }

  function handleDragOver(
    event: DragEvent<HTMLElement>,
    status: TaskStatusValue
  ) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStatus(status);
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: TaskStatusValue) {
    event.preventDefault();
    setDragOverStatus(null);
    const taskId = event.dataTransfer.getData("text/plain");
    if (!taskId) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.status === status) return;
    if (!confirmCompleteDespiteBlockers(task, status)) return;
    void state.applyPatch(taskId, { status });
  }

  function handleCardClick(taskId: string) {
    if (dragInProgress.current) return;
    const task = tasks.find((item) => item.id === taskId);
    if (task) router.push(`/control/projects/${task.projectId}/tasks/${task.id}`);
  }

  return (
    <>
      <TaskToolbar
        controls={controls}
        onChange={setControls}
        members={members}
        variant="board"
      />
      <div
        style={{
          display: "flex",
          gap: 16,
          alignItems: "flex-start",
        }}
      >
        <div className={kit.board} style={{ flex: 1, minWidth: 0 }}>
        {BOARD_STATUS_VALUES.map((status) => {
          const columnTasks = tasksByStatus.get(status) ?? [];
          const meta = statusMeta(status);
          const isDragOver = dragOverStatus === status;
          return (
            <section
              key={status}
              className={kit.column}
              style={
                isDragOver
                  ? {
                      borderColor: "rgba(217, 45, 32, 0.65)",
                      background: "rgba(217, 45, 32, 0.08)",
                    }
                  : undefined
              }
              onDragOver={(event) => handleDragOver(event, status)}
              onDragLeave={() => setDragOverStatus(null)}
              onDrop={(event) => handleDrop(event, status)}
            >
              <header className={kit.columnHead}>
                <h2 className={kit.columnTitle}>
                  <span
                    className={styles.pillDot}
                    style={{ background: meta.color, marginRight: 7 }}
                  />
                  {meta.label}
                </h2>
                <span className={kit.columnMeta}>
                  {columnTasks.length}{" "}
                  {columnTasks.length === 1 ? "task" : "tasks"}
                </span>
              </header>

              {columnTasks.map((task) => {
                const overdue = isOverdue(task.dueDate, task.status, today);
                const subtaskDone = task.subtasks.filter(
                  (sub) => sub.status === "done"
                ).length;
                const name = memberName(task.assignedTo);
                return (
                  <article
                    key={task.id}
                    className={styles.boardCard}
                    draggable
                    onMouseEnter={() => router.prefetch(`/control/projects/${task.projectId}/tasks/${task.id}`)}
                    onDragStart={(event) => handleDragStart(event, task.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => handleCardClick(task.id)}
                    title="Open task"
                  >
                    <p className={styles.boardCardTitle}>{task.title}</p>
                    {task.projectName && (
                      <p className={styles.boardCardProject}>
                        {task.projectName}
                      </p>
                    )}
                    <div className={styles.boardCardRow}>
                      <PriorityFlag priority={task.priority} size={14} />
                      <BlockedBadge count={task.openBlockerCount} />
                      {task.dueDate && (
                        <span
                          className={`${styles.dueChip} ${overdue ? styles.dueChipOverdue : task.dueDate === today ? styles.dueChipToday : ""}`}
                        >
                          {dueLabel(task.dueDate, today)}
                          {overdue ? " · overdue" : ""}
                        </span>
                      )}
                      {task.estimateMinutes != null &&
                        task.estimateMinutes > 0 && (
                          <span className={styles.miniChip}>
                            ⏱ {formatMinutes(task.estimateMinutes)}
                          </span>
                        )}
                      {task.runningEntry && (
                        <span
                          className={styles.miniChip}
                          style={{ color: "#12805C" }}
                        >
                          ● timer
                        </span>
                      )}
                    </div>
                    <div className={styles.boardCardFoot}>
                      {task.subtasks.length > 0 ? (
                        <span className={styles.subProgress}>
                          ☰ {subtaskDone}/{task.subtasks.length}
                          <span className={styles.subProgressTrack}>
                            <span
                              className={styles.subProgressFill}
                              style={{
                                width: `${Math.round((subtaskDone / task.subtasks.length) * 100)}%`,
                              }}
                            />
                          </span>
                        </span>
                      ) : (
                        <span />
                      )}
                      {task.assignedTo && name ? (
                        <Avatar userId={task.assignedTo} name={name} size={22} />
                      ) : null}
                    </div>
                  </article>
                );
              })}

              {columnTasks.length === 0 && (
                <p
                  className={kit.cardMeta}
                  style={{ textAlign: "center", padding: "10px 0" }}
                >
                  No tasks here yet.
                </p>
              )}
              <BoardColumnAdd
                status={status}
                projects={projectOptions}
                defaultProjectId={projectFilter || undefined}
                onAdd={handleQuickAdd}
              />
            </section>
          );
        })}
        </div>

        {cancelledExpanded ? (
          <section
            className={kit.column}
            style={{ flex: "0 0 280px", width: 280 }}
            onDragOver={(event) => handleDragOver(event, "cancelled")}
            onDragLeave={() => setDragOverStatus(null)}
            onDrop={(event) => handleDrop(event, "cancelled")}
          >
            <header className={kit.columnHead}>
              <h2 className={kit.columnTitle}>
                <span
                  className={styles.pillDot}
                  style={{
                    background: statusMeta("cancelled").color,
                    marginRight: 7,
                  }}
                />
                {statusMeta("cancelled").label}
              </h2>
              <span className={kit.columnMeta}>
                {cancelledTasks.length}{" "}
                {cancelledTasks.length === 1 ? "task" : "tasks"}{" "}
                <button
                  type="button"
                  onClick={() => setCancelledExpanded(false)}
                  aria-label="Collapse the Cancelled column"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--tc-muted)",
                    cursor: "pointer",
                    font: "inherit",
                    padding: "0 0 0 6px",
                  }}
                >
                  »
                </button>
              </span>
            </header>
            {cancelledTasks.map((task) => {
              const name = memberName(task.assignedTo);
              return (
                <article
                  key={task.id}
                  className={styles.boardCard}
                  draggable
                  onDragStart={(event) => handleDragStart(event, task.id)}
                  onDragEnd={handleDragEnd}
                  onClick={() => handleCardClick(task.id)}
                  title="Open task"
                >
                  <p className={styles.boardCardTitle}>{task.title}</p>
                  {task.projectName && (
                    <p className={styles.boardCardProject}>
                      {task.projectName}
                    </p>
                  )}
                  <div className={styles.boardCardRow}>
                    <PriorityFlag priority={task.priority} size={14} />
                    {task.assignedTo && name ? (
                      <Avatar userId={task.assignedTo} name={name} size={22} />
                    ) : null}
                  </div>
                </article>
              );
            })}
            {cancelledTasks.length === 0 && (
              <p
                className={kit.cardMeta}
                style={{ textAlign: "center", padding: "10px 0" }}
              >
                No tasks here yet.
              </p>
            )}
            <BoardColumnAdd
              status="cancelled"
              projects={projectOptions}
              defaultProjectId={projectFilter || undefined}
              onAdd={handleQuickAdd}
            />
          </section>
        ) : (
          <button
            type="button"
            onClick={() => setCancelledExpanded(true)}
            onDragOver={(event) => handleDragOver(event, "cancelled")}
            onDrop={(event) => handleDrop(event, "cancelled")}
            aria-label={`Expand the Cancelled column, ${cancelledTasks.length} tasks`}
            title="Cancelled — click to expand"
            style={{
              flex: "0 0 44px",
              width: 44,
              alignSelf: "stretch",
              minHeight: 180,
              background: "rgba(87, 70, 44, 0.04)",
              border: `1px solid ${dragOverStatus === "cancelled" ? "rgba(217, 45, 32, 0.65)" : "var(--tc-border)"}`,
              borderRadius: 18,
              color: "var(--tc-muted)",
              cursor: "pointer",
              writingMode: "vertical-rl",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              font: "inherit",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              padding: "14px 0",
            }}
          >
            <span
              className={styles.pillDot}
              style={{ background: statusMeta("cancelled").color }}
            />
            Cancelled · {cancelledTasks.length}
          </button>
        )}
      </div>

      {modalTask && (
        <TaskModal
          task={modalTask}
          members={members}
          currentUserId={currentUserId}
          onClose={() => setModalTaskId(null)}
          applyPatch={state.applyPatch}
          applySubtasks={state.applySubtasks}
          applyAddSubtask={state.applyAddSubtask}
          applyConfirmSubtask={state.applyConfirmSubtask}
          applyRollbackSubtask={state.applyRollbackSubtask}
          applyTime={state.applyTime}
          applyBlockerCount={state.applyBlockerCount}
          applyAddTask={state.applyOptimisticAdd}
          applyDelete={state.applyDelete}
          onError={state.showToast}
        />
      )}
      <TaskToast message={state.toast} />
    </>
  );
}
