"use client";

import { useMemo, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  CalendarDays,
  Columns3,
  FolderKanban,
  LoaderCircle,
  Plus,
  Search,
  Table2,
} from "lucide-react";
import {
  PROJECT_STATUSES_WIDE,
  type ProjectStatusWide,
} from "@/types/control/projects";
import { Avatar } from "../ui/task-bits";
import SubmitButton from "../ui/submit-button";
import { createProject } from "./actions";
import { updateProjectInline } from "./inline-actions";
import kit from "../ui/ui.module.css";
import styles from "./projects-index.module.css";

export type ProjectCardData = {
  id: string;
  name: string;
  icon: string | null;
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

function labelFor(status: string) {
  return status.replaceAll("_", " ");
}

function progressOf(project: ProjectCardData) {
  return project.total > 0 ? Math.round((project.done / project.total) * 100) : 0;
}

function dueLabel(value: string | null) {
  if (!value) return "No due date";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function isOverdue(value: string | null, status: string) {
  return Boolean(value && value < new Date().toISOString().slice(0, 10) && !["completed", "cancelled", "archived"].includes(status));
}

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
  const [activeView, setActiveView] = useState<"list" | "board">(view);
  const [activeStatus, setActiveStatus] = useState(statusFilter || "all");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<ProjectStatusWide | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const dragInProgress = useRef(false);
  const router = useRouter();

  const visibleProjects = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return projects.filter((project) => {
      if (activeStatus !== "all" && project.status !== activeStatus) return false;
      return !needle || `${project.name} ${project.companyName ?? ""} ${project.managerName ?? ""}`.toLowerCase().includes(needle);
    });
  }, [projects, activeStatus, search]);

  const statusCounts = useMemo(
    () => Object.fromEntries(PROJECT_STATUSES_WIDE.map((status) => [status, projects.filter((project) => project.status === status).length])),
    [projects]
  );

  async function changeStatus(projectId: string, status: ProjectStatusWide) {
    if (pendingIds.has(projectId)) return;
    const previousStatus = projects.find((project) => project.id === projectId)?.status;
    if (!previousStatus || previousStatus === status) return;

    setPendingIds((current) => new Set(current).add(projectId));
    setProjects((current) => current.map((project) => project.id === projectId ? { ...project, status } : project));
    const result = await updateProjectInline(projectId, { status });
    if (!result.ok) {
      setProjects((current) => current.map((project) => project.id === projectId ? { ...project, status: previousStatus } : project));
      setErrorNote(result.error);
    }
    setPendingIds((current) => {
      const next = new Set(current);
      next.delete(projectId);
      return next;
    });
  }

  async function archiveProject(projectId: string) {
    await changeStatus(projectId, "archived");
  }

  function handleDragStart(event: DragEvent<HTMLElement>, projectId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", projectId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: ProjectStatusWide) {
    event.preventDefault();
    setDragOverStatus(null);
    const projectId = event.dataTransfer.getData("text/plain");
    if (!projectId) return;
    const project = projects.find((item) => item.id === projectId);
    if (project && project.status !== status) void changeStatus(projectId, status);
  }

  function renderBoardCard(project: ProjectCardData) {
    const pct = progressOf(project);
    const overdue = isOverdue(project.dueDate, project.status);
    return (
      <article
        key={project.id}
        className={styles.boardCard}
        draggable
        onDragStart={(event) => handleDragStart(event, project.id)}
        onDragEnd={() => window.setTimeout(() => { dragInProgress.current = false; }, 60)}
      >
        <div className={styles.cardTags}>
          <span className={`${styles.status} ${styles[`status_${project.status}`] ?? ""}`}>
            <span className={styles.statusDot} />{labelFor(project.status)}
          </span>
          {pendingIds.has(project.id) && <LoaderCircle size={14} className={styles.spin} aria-label="Saving" />}
        </div>
        <h3 className={styles.boardCardTitle}>
          <Link href={`/control/projects/${project.id}`} onClick={(event) => { if (dragInProgress.current) event.preventDefault(); }}>
            {project.icon ? `${project.icon} ` : ""}{project.name}
          </Link>
        </h3>
        <p className={styles.boardMeta}>{project.companyName ?? "No client linked"}</p>
        <div className={styles.progressLine}>
          <span><span style={{ width: `${pct}%` }} /></span>
          <small>{project.done}/{project.total}</small>
        </div>
        <div className={styles.cardFoot}>
          <span className={`${styles.due} ${overdue ? styles.overdue : ""}`}><CalendarDays size={13} />{dueLabel(project.dueDate)}</span>
          {project.managerId ? <Avatar userId={project.managerId} name={project.managerName ?? "Team member"} size={24} /> : <span className={styles.unassigned}>Unassigned</span>}
        </div>
      </article>
    );
  }

  return (
    <>
      <section className={styles.workspace}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} aria-hidden />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects…" aria-label="Search projects" />
          </label>
          <div className={styles.viewToggle} role="group" aria-label="Project view">
            <button type="button" className={activeView === "list" ? styles.viewActive : ""} aria-pressed={activeView === "list"} onClick={() => setActiveView("list")}><Table2 size={14} /> Table</button>
            <button type="button" className={activeView === "board" ? styles.viewActive : ""} aria-pressed={activeView === "board"} onClick={() => setActiveView("board")}><Columns3 size={14} /> Board</button>
          </div>
          <button type="button" className={kit.btnPrimary} onClick={() => setShowCreate((open) => !open)} aria-expanded={showCreate}>
            <Plus size={16} />{showCreate ? "Close" : "New project"}
          </button>
        </div>

        <div className={styles.filters} role="group" aria-label="Filter projects by status">
          <button type="button" className={activeStatus === "all" ? styles.filterActive : ""} onClick={() => setActiveStatus("all")} aria-pressed={activeStatus === "all"}>All <span>{projects.length}</span></button>
          {PROJECT_STATUSES_WIDE.map((status) => (
            <button key={status} type="button" className={activeStatus === status ? styles.filterActive : ""} onClick={() => setActiveStatus(status)} aria-pressed={activeStatus === status}>
              {labelFor(status)} <span>{statusCounts[status] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className={styles.workspaceMeta}>
          <span><FolderKanban size={15} />{visibleProjects.length} project{visibleProjects.length === 1 ? "" : "s"}</span>
          <span>{projects.filter((project) => project.status === "active").length} active</span>
          <span>{projects.filter((project) => project.status === "at_risk").length} at risk</span>
          <span className={styles.metaSpacer} />
          <span className={styles.hint}>Changes save as you make them</span>
        </div>
      </section>

      {errorNote && <div className={kit.error} role="alert">{errorNote}</div>}

      {showCreate && (
        <section className={`${kit.panel} ${styles.createPanel}`}>
          <div className={styles.createHeading}>
            <span className={styles.createIcon}><Plus size={17} /></span>
            <div><h2 className={kit.panelTitle}>Create a project</h2><p className={kit.panelHint}>Set up the work, connect the client and choose a starting template.</p></div>
          </div>
          <form action={createProject} className={kit.form}>
            <div className={kit.formRow}>
              <label className={kit.field}><span className={kit.label}>Project name *</span><input className={kit.input} name="name" placeholder="e.g. Website launch" required /></label>
              <label className={kit.field}><span className={kit.label}>Client company</span><select className={kit.select} name="company_id" defaultValue=""><option value="">No company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label>
              <label className={kit.field}><span className={kit.label}>Status</span><select className={kit.select} name="status" defaultValue="planning">{PROJECT_STATUSES_WIDE.map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}</select></label>
            </div>
            <div className={kit.formRow}>
              <label className={kit.field}><span className={kit.label}>Start date</span><input className={kit.input} name="start_date" type="date" /></label>
              <label className={kit.field}><span className={kit.label}>Due date</span><input className={kit.input} name="due_date" type="date" /></label>
            </div>
            <label className={kit.field}><span className={kit.label}>Description</span><textarea className={kit.textarea} name="description" placeholder="What does success look like?" /></label>
            <div className={styles.createActions}><button type="button" className={kit.btnGhost} onClick={() => setShowCreate(false)}>Cancel</button><SubmitButton label="Create project" pendingLabel="Creating…" /></div>
          </form>
          {templates.length > 0 && (
            <div className={styles.templatePicker}>
              <span>Or start from a template</span>
              <select
                defaultValue=""
                onChange={(event) => {
                  if (event.target.value) router.push(`/control/projects/templates/${event.target.value}`);
                }}
                aria-label="Choose a project template"
              >
                <option value="">Choose a template…</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
              <Link className={styles.templateLink} href="/control/projects/templates">Browse all →</Link>
            </div>
          )}
        </section>
      )}

      {visibleProjects.length === 0 ? (
        <div className={kit.empty}><p className={kit.emptyTitle}>{projects.length ? "No projects match" : "No projects yet"}</p><p className={kit.emptyText}>{projects.length ? "Try another search or status filter." : "Create your first project or start from a template."}</p><button type="button" className={kit.btnPrimary} onClick={() => setShowCreate(true)}><Plus size={15} />Create project</button></div>
      ) : activeView === "board" ? (
        <div className={styles.board}>
          {PROJECT_STATUSES_WIDE.filter((status) => activeStatus === "all" || activeStatus === status).map((status) => {
            const columnProjects = visibleProjects.filter((project) => project.status === status);
            const highlighted = dragOverStatus === status;
            return (
              <section key={status} className={`${styles.column} ${highlighted ? styles.columnOver : ""}`} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDragOverStatus(status); }} onDragLeave={() => setDragOverStatus(null)} onDrop={(event) => handleDrop(event, status)}>
                <header className={styles.columnHead}><span className={`${styles.columnDot} ${styles[`dot_${status}`] ?? ""}`} /><h2>{labelFor(status)}</h2><span className={styles.columnCount}>{columnProjects.length}</span></header>
                <div className={styles.columnBody}>{columnProjects.map(renderBoardCard)}{columnProjects.length === 0 && <p className={styles.columnEmpty}>Drop a project here</p>}</div>
              </section>
            );
          })}
        </div>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Task progress</th><th>Manager</th><th>Due date</th><th aria-label="Actions" /></tr></thead>
              <tbody>{visibleProjects.map((project) => {
                const pct = progressOf(project);
                const overdue = isOverdue(project.dueDate, project.status);
                return (
                  <tr key={project.id}>
                    <td><Link className={styles.projectName} href={`/control/projects/${project.id}`}>{project.icon ? `${project.icon} ` : ""}{project.name}</Link><span className={styles.projectMeta}>{project.total} task{project.total === 1 ? "" : "s"}</span></td>
                    <td className={styles.muted}>{project.companyName ?? "—"}</td>
                    <td><label className={`${styles.statusSelect} ${styles[`status_${project.status}`] ?? ""}`}><span className={styles.statusDot} /><select aria-label={`Status for ${project.name}`} value={project.status} disabled={pendingIds.has(project.id)} onChange={(event) => void changeStatus(project.id, event.target.value as ProjectStatusWide)}>{PROJECT_STATUSES_WIDE.map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}</select>{pendingIds.has(project.id) && <LoaderCircle size={13} className={styles.spin} />}</label></td>
                    <td><div className={styles.progressCell}><span className={styles.progressLine}><span><span style={{ width: `${pct}%` }} /></span><small>{pct}%</small></span><span className={styles.muted}>{project.done}/{project.total} done</span></div></td>
                    <td>{project.managerId ? <span className={styles.owner}><Avatar userId={project.managerId} name={project.managerName ?? "Team member"} size={25} />{project.managerName ?? "Team member"}</span> : <span className={styles.muted}>Unassigned</span>}</td>
                    <td><span className={`${styles.due} ${overdue ? styles.overdue : ""}`}><CalendarDays size={13} />{dueLabel(project.dueDate)}</span></td>
                    <td><button type="button" className={styles.archiveButton} onClick={() => void archiveProject(project.id)} disabled={project.status === "archived" || pendingIds.has(project.id)} aria-label={`Archive ${project.name}`} title="Archive project"><Archive size={15} /></button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <div className={styles.mobileCards}>
            {visibleProjects.map((project) => {
              const pct = progressOf(project);
              const overdue = isOverdue(project.dueDate, project.status);
              return (
                <article key={project.id} className={styles.mobileCard}>
                  <div className={styles.mobileCardHead}>
                    <div className={styles.mobileProjectTitle}><Link href={`/control/projects/${project.id}`}>{project.name}</Link><span>{project.total} task{project.total === 1 ? "" : "s"}</span></div>
                    <button type="button" className={styles.archiveButton} onClick={() => void archiveProject(project.id)} disabled={project.status === "archived" || pendingIds.has(project.id)} aria-label={`Archive ${project.name}`}><Archive size={15} /></button>
                  </div>
                  <div className={styles.mobileCardMeta}>
                    <label className={`${styles.statusSelect} ${styles[`status_${project.status}`] ?? ""}`}><span className={styles.statusDot} /><select aria-label={`Status for ${project.name}`} value={project.status} disabled={pendingIds.has(project.id)} onChange={(event) => void changeStatus(project.id, event.target.value as ProjectStatusWide)}>{PROJECT_STATUSES_WIDE.map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}</select>{pendingIds.has(project.id) && <LoaderCircle size={13} className={styles.spin} />}</label>
                    <span>{project.companyName ?? "No client"}</span>
                  </div>
                  <div className={styles.mobileProgress}><span className={styles.progressLine}><span><span style={{ width: `${pct}%` }} /></span><small>{pct}%</small></span><span>{project.done}/{project.total} tasks done</span></div>
                  <div className={styles.mobileCardFoot}>
                    {project.managerId ? <span className={styles.owner}><Avatar userId={project.managerId} name={project.managerName ?? "Team member"} size={23} />{project.managerName ?? "Team member"}</span> : <span className={styles.muted}>Unassigned</span>}
                    <span className={`${styles.due} ${overdue ? styles.overdue : ""}`}><CalendarDays size={13} />{dueLabel(project.dueDate)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
