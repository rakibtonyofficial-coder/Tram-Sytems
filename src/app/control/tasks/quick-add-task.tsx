"use client";

import { useEffect, useRef } from "react";
import { quickAddTask } from "./quick-add-actions";
import styles from "../ui/ui.module.css";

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
        <button
          type="submit"
          className={styles.btnPrimary}
          disabled={!hasProjects}
        >
          Add task
        </button>
      </form>
    </section>
  );
}
