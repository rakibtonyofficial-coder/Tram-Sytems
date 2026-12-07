"use client";

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { quickAddTask } from "./quick-add-actions";
import styles from "../ui/ui.module.css";

/**
 * The bar's submit button: disables itself while the quick-add
 * action is pending so a double click / double Enter cannot create
 * the task twice. Also stays disabled until a project exists.
 */
function QuickAddButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      className={styles.btnPrimary}
      disabled={disabled || pending}
      aria-disabled={disabled || pending}
    >
      {pending ? "Saving…" : "Add task"}
    </button>
  );
}

export type QuickAddProjectOption = {
  id: string;
  name: string;
};

/**
 * Slim quick-add bar for My Work: title + project + due date, one
 * submit. Enter in the title field submits the form natively. The bar
 * is disabled (with a hint) until the workspace has a project.
 */
export default function QuickAddTask({
  projects,
}: {
  projects: QuickAddProjectOption[];
}) {
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const hasProjects = projects.length > 0;

  return (
    <section className={styles.panel} style={{ padding: "14px 18px" }}>
      <form
        action={quickAddTask}
        className={styles.toolbar}
        aria-label="Quick add a task"
      >
        <input
          ref={titleRef}
          className={`${styles.input} ${styles.grow}`}
          name="title"
          placeholder={
            hasProjects
              ? "Add a task and press Enter…"
              : "Create a project first — tasks live inside projects"
          }
          required
          disabled={!hasProjects}
          aria-label="Task title"
        />
        <select
          className={styles.select}
          name="project_id"
          required
          disabled={!hasProjects}
          defaultValue={projects[0]?.id ?? ""}
          aria-label="Project"
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <input
          className={styles.input}
          type="date"
          name="due_date"
          disabled={!hasProjects}
          style={{ width: "auto" }}
          aria-label="Due date"
        />
        <QuickAddButton disabled={!hasProjects} />
      </form>
    </section>
  );
}
