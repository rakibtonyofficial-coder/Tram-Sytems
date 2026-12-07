"use client";

import { useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PROJECT_STATUSES_WIDE,
  type ProjectStatusWide,
} from "@/types/control/projects";
import { Avatar } from "../ui/task-bits";
import SubmitButton from "../ui/submit-button";
import { createProject } from "./actions";
import { updateProjectInline } from "./inline-actions";
import styles from "../ui/ui.module.css";

export type ProjectCardData = {
  id: string;
  name: string;
  status: string;
  companyName: string | null;
  dueDate: string | null;
  managerId: string | null;
  managerName: string | null;
  total: number;
  done: number;
};

export type ProjectTemplateOption = { id: string; name: string };
export type ProjectCompanyOption = { id: string; name: string };

function projectStatusBadge(status: string): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
    case "at_risk":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

function progressOf(project: ProjectCardData): number {
  return project.total > 0
    ? Math.round((project.done / project.total) * 100)
    : 0;
}

function ManagerAvatar({ project }: { project: ProjectCardData }) {
  if (!project.managerId) return null;
  const name = project.managerName ?? "Team member";
  return (
    <span
      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
      title={`Manager: ${name}`}
    >
      <Avatar userId={project.managerId} name={name} size={22} />
      <span>{name}</span>
    </span>
  );
}

/**
 * Projects index body (list + board) as one client island so the
 * board drag, the card Archive quick action and the "+ New project"
 * toggle panel all share one optimistic project list. Status changes
 * go through updateProjectInline; failures revert and surface a note.
 */
export default function ProjectsIndexClient({
  initialProjects,
  view,
  statusFilter,
  companies,
  templates,
}: {
  initialProjects: ProjectCardData[];
  view: "list" | "board";
  statusFilter: string;
  companies: ProjectCompanyOption[];
  templates: ProjectTemplateOption[];
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [showCreate, setShowCreate] = useState(false);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] =
    useState<ProjectStatusWide | null>(null);
  const dragInProgress = useRef(false);
  const router = useRouter();

  async function changeStatus(
    projectId: string,
    status: ProjectStatusWide
  ): Promise<void> {
    const previous = projects;
    setProjects((current) =>
      current.map((project) =>
        project.id === projectId ? { ...project, status } : project
      )
    );
    const result = await updateProjectInline(projectId, { status });
    if (!result.ok) {
      setProjects(previous);
      setErrorNote(result.error);
    }
  }

  /** Archive quick action: optimistic removal from non-archived
   *  views (in board view the card instead moves to the Archived
   *  column, which is that view's archived view). Reverts on failure. */
  async function archiveProject(projectId: string): Promise<void> {
    const previous = projects;
    if (view === "board" || statusFilter === "archived") {
      setProjects((current) =>
        current.map((project) =>
          project.id === projectId
            ? { ...project, status: "archived" }
            : project
        )
      );
    } else {
      setProjects((current) =>
        current.filter((project) => project.id !== projectId)
      );
    }
    const result = await updateProjectInline(projectId, {
      status: "archived",
    });
    if (!result.ok) {
      setProjects(previous);
      setErrorNote(result.error);
    }
  }

  function handleDragStart(event: DragEvent<HTMLElement>, projectId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", projectId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
    setTimeout(() => {
      dragInProgress.current = false;
    }, 60);
  }

  function handleDrop(
    event: DragEvent<HTMLElement>,
    status: ProjectStatusWide
  ) {
    event.preventDefault();
    setDragOverStatus(null);
    const projectId = event.dataTransfer.getData("text/plain");
    if (!projectId) return;
    const project = projects.find((item) => item.id === projectId);
    if (!project || project.status === status) return;
    void changeStatus(projectId, status);
  }

  function renderCard(project: ProjectCardData, inBoard: boolean) {
    const pct = progressOf(project);
    return (
      <article
        key={project.id}
        className={inBoard ? styles.card : styles.panel}
        draggable={inBoard}
        onDragStart={
          inBoard ? (event) => handleDragStart(event, project.id) : undefined
        }
        onDragEnd={inBoard ? handleDragEnd : undefined}
      >
        <span className={projectStatusBadge(project.status)}>
          {project.status}
        </span>
        <h3
          className={styles.panelTitle}
          style={{ marginTop: 12, fontSize: 17 }}
        >
          <Link
            href={`/control/projects/${project.id}`}
            style={{ color: "inherit", textDecoration: "none" }}
          >
            {project.name}
          </Link>
        </h3>
        <p className={styles.cardMeta}>
          {project.companyName ?? "No client linked"}
          {project.dueDate ? ` · due ${project.dueDate}` : ""}
        </p>
        {project.managerId && (
          <p className={styles.cardMeta} style={{ marginTop: 8 }}>
            <ManagerAvatar project={project} />
          </p>
        )}
        <div className={styles.progressTrack} style={{ marginTop: 14 }}>
          <div
            className={styles.progressFill}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className={styles.cardMeta} style={{ marginTop: 8 }}>
          {project.done} of {project.total} tasks done · {pct}%
        </p>
        {project.status !== "archived" && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
              onClick={() => void archiveProject(project.id)}
            >
              Archive
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <>
      <div className={styles.toolbar} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={() => setShowCreate((open) => !open)}
          aria-expanded={showCreate}
        >
          {showCreate ? "Close" : "+ New project"}
        </button>
      </div>

      {errorNote && (
        <div className={styles.error} role="alert">
          {errorNote}
        </div>
      )}

      {showCreate && (
        <section className={styles.panel} style={{ marginBottom: 16 }}>
          <h2 className={styles.panelTitle}>Create a project</h2>
          <p className={styles.panelHint}>
            Set up the engagement, link the client company and start adding
            tasks.
          </p>
          <form action={createProject} className={styles.form}>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Project name *</span>
                <input className={styles.input} name="name" required />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Client company</span>
                <select
                  className={styles.select}
                  name="company_id"
                  defaultValue=""
                >
                  <option value="">No company</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Status</span>
                <select
                  className={styles.select}
                  name="status"
                  defaultValue="planning"
                >
                  {PROJECT_STATUSES_WIDE.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Start date</span>
                <input className={styles.input} name="start_date" type="date" />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Due date</span>
                <input className={styles.input} name="due_date" type="date" />
              </label>
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <textarea className={styles.textarea} name="description" />
            </label>
            <div>
              <SubmitButton label="Create project" />
            </div>
          </form>

          <hr className={styles.divider} style={{ margin: "18px 0" }} />
          <label className={styles.field}>
            <span className={styles.label}>Start from template</span>
            <select
              className={styles.select}
              defaultValue=""
              disabled={templates.length === 0}
              onChange={(event) => {
                const templateId = event.target.value;
                if (templateId) {
                  // The template page hosts the create-from-template
                  // form; choosing one routes there with it open.
                  router.push(`/control/projects/templates/${templateId}`);
                }
              }}
              aria-label="Start from a template"
            >
              <option value="">
                {templates.length === 0
                  ? "No templates yet"
                  : "Choose a template…"}
              </option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </label>
          <p className={styles.panelHint}>
            Picking a template opens its page, where the
            create-from-template form starts the project with the
            template&apos;s tasks, subtasks and milestones.
          </p>
        </section>
      )}

      {projects.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No projects yet</p>
          <p className={styles.emptyText}>
            Create the first one with “+ New project” above — client work,
            internal builds and growth sprints all live here.
          </p>
        </div>
      ) : view === "board" ? (
        <div className={styles.board}>
          {PROJECT_STATUSES_WIDE.map((status) => {
            const columnProjects = projects.filter(
              (project) => project.status === status
            );
            const isDragOver = dragOverStatus === status;
            return (
              <section
                key={status}
                className={styles.column}
                style={
                  isDragOver
                    ? {
                        borderColor: "rgba(217, 45, 32, 0.65)",
                        background: "rgba(217, 45, 32, 0.08)",
                      }
                    : undefined
                }
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDragOverStatus(status);
                }}
                onDragLeave={() => setDragOverStatus(null)}
                onDrop={(event) => handleDrop(event, status)}
              >
                <header className={styles.columnHead}>
                  <h3 className={styles.columnTitle}>{status}</h3>
                  <span className={styles.columnMeta}>
                    {columnProjects.length}
                  </span>
                </header>
                {columnProjects.map((project) => renderCard(project, true))}
                {columnProjects.length === 0 && (
                  <p
                    className={styles.cardMeta}
                    style={{ textAlign: "center", padding: "10px 0" }}
                  >
                    No projects here.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className={styles.grid3}>
          {projects.map((project) => renderCard(project, false))}
        </div>
      )}
    </>
  );
}
