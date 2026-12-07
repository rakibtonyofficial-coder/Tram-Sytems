"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  TaskViewMember,
  TaskViewTask,
} from "@/types/control/task-view";
import TaskModal from "../../ui/task-modal";
import { TaskListView, TaskToast, useTaskState } from "../../ui/task-list";
import {
  TaskToolbar,
  createTaskViewControls,
  filterTaskList,
  type TaskViewControls,
} from "../../ui/task-toolbar";
import { todayStr } from "../../ui/task-bits";
import ProjectBoard from "./project-board";
import OverviewWidgets, {
  type OverviewWidgetsData,
} from "./overview-widgets";
import styles from "../../ui/ui.module.css";
import listStyles from "../../ui/task-list.module.css";

/**
 * The project's Tasks section: one shared optimistic store feeding
 * both the ClickUp List view and the Board view, with the task
 * modal available from either. One set of view controls (search /
 * filters / grouping / sorting) drives both views — the board
 * honours the same search + filters, its columns stay status-based.
 * Replaces the old board-only section plus the standalone "Add a
 * task" form (quick-add rows in the list cover creation; the modal
 * covers full editing).
 */
export default function ProjectTasks({
  projectId,
  initialTasks,
  members,
  currentUserId,
  widgetsData,
}: {
  projectId: string;
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
  /** Overview widgets (server-computed); rows open this store's modal. */
  widgetsData?: OverviewWidgetsData;
}) {
  const router = useRouter();
  const state = useTaskState(initialTasks);
  const [view, setView] = useState<"list" | "board">("list");
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const [controls, setControls] = useState<TaskViewControls>(() =>
    createTaskViewControls()
  );

  const modalTask = modalTaskId
    ? (state.tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  const boardTasks = filterTaskList(
    state.tasks,
    controls,
    currentUserId,
    todayStr()
  );

  return (
    <section>
      {widgetsData && (
        <OverviewWidgets
          data={widgetsData}
          onOpenTask={(taskId) =>
            router.push(`/control/projects/${projectId}/tasks/${taskId}`)
          }
        />
      )}
      <div
        className={styles.linkRow}
        style={{ justifyContent: "space-between", marginBottom: 12 }}
      >
        <h2 className={styles.panelTitle} style={{ margin: 0 }}>
          Tasks
        </h2>
        <div className={listStyles.viewToggle} role="tablist" aria-label="Task views">
          <button
            type="button"
            role="tab"
            aria-selected={view === "list"}
            className={`${listStyles.viewToggleBtn} ${view === "list" ? listStyles.viewToggleBtnActive : ""}`}
            onClick={() => setView("list")}
          >
            ☰ List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "board"}
            className={`${listStyles.viewToggleBtn} ${view === "board" ? listStyles.viewToggleBtnActive : ""}`}
            onClick={() => setView("board")}
          >
            ▦ Board
          </button>
        </div>
      </div>

      {view === "list" ? (
        <TaskListView
          state={state}
          members={members}
          currentUserId={currentUserId}
          fixedProjectId={projectId}
          modalTaskId={modalTaskId}
          onModalChange={setModalTaskId}
          showModal={false}
          controls={controls}
          onControlsChange={setControls}
          groupByOptions={["status", "assignee", "priority"]}
        />
      ) : (
        <>
          <TaskToolbar
            controls={controls}
            onChange={setControls}
            members={members}
            variant="board"
          />
          <ProjectBoard
            tasks={boardTasks}
            members={members}
            onMove={(taskId, status) =>
              void state.applyPatch(taskId, { status })
            }
            onOpen={(taskId) =>
              router.push(`/control/projects/${projectId}/tasks/${taskId}`)
            }
            projectId={projectId}
            onQuickAddTask={state.applyOptimisticAdd}
            onConfirmQuickAdd={state.applyConfirmAdd}
            onRollbackQuickAdd={state.applyRollbackAdd}
            onError={state.showToast}
          />
        </>
      )}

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
    </section>
  );
}
