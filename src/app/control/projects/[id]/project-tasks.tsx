"use client";

import { useState } from "react";
import type {
  TaskViewMember,
  TaskViewTask,
} from "@/types/control/task-view";
import TaskModal from "../../ui/task-modal";
import { TaskListView, TaskToast, useTaskState } from "../../ui/task-list";
import ProjectBoard from "./project-board";
import styles from "../../ui/ui.module.css";
import listStyles from "../../ui/task-list.module.css";

/**
 * The project's Tasks section: one shared optimistic store feeding
 * both the ClickUp List view and the Board view, with the task
 * modal available from either. Replaces the old board-only section
 * plus the standalone "Add a task" form (quick-add rows in the
 * list cover creation; the modal covers full editing).
 */
export default function ProjectTasks({
  projectId,
  initialTasks,
  members,
  currentUserId,
}: {
  projectId: string;
  initialTasks: TaskViewTask[];
  members: TaskViewMember[];
  currentUserId: string;
}) {
  const state = useTaskState(initialTasks);
  const [view, setView] = useState<"list" | "board">("list");
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);

  const modalTask = modalTaskId
    ? (state.tasks.find((task) => task.id === modalTaskId) ?? null)
    : null;

  return (
    <section>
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
        />
      ) : (
        <ProjectBoard
          tasks={state.tasks}
          members={members}
          onMove={(taskId, status) =>
            void state.applyPatch(taskId, { status })
          }
          onOpen={setModalTaskId}
        />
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
          applyDelete={state.applyDelete}
          onError={state.showToast}
        />
      )}
      <TaskToast message={state.toast} />
    </section>
  );
}
