import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Project,
  type Task,
} from "@/types/control/projects";
import ProjectBoard, { type BoardTask } from "./project-board";
import { createTask, updateProject } from "./actions";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProjectRow = Project & { companies: { id: string; name: string } | null };

type MemberOption = { id: string; name: string };

function projectStatusBadge(status: Project["status"]): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

async function loadMembers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workspaceId: string
): Promise<MemberOption[]> {
  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const userIds = (memberRows ?? []).map((row) => row.user_id as string);
  if (userIds.length === 0) return [];

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", userIds);

  const nameById = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    nameById.set(
      profile.id as string,
      (profile.full_name as string | null)?.trim() || "Team member"
    );
  }

  return userIds.map((id) => ({ id, name: nameById.get(id) ?? "Team member" }));
}

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: projectData } = await supabase
    .from("projects")
    .select("*, companies(id, name)")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!projectData) notFound();
  const project = projectData as ProjectRow;

  const [{ data: taskData }, { data: subtaskRows }, { data: companies }, members] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("*")
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .is("parent_id", null)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("tasks")
        .select("id, parent_id")
        .eq("project_id", id)
        .eq("workspace_id", workspaceId)
        .not("parent_id", "is", null),
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name"),
      loadMembers(supabase, workspaceId),
    ]);

  const tasks = (taskData ?? []) as Task[];

  const subtaskCounts = new Map<string, number>();
  for (const row of subtaskRows ?? []) {
    const parentId = row.parent_id as string;
    subtaskCounts.set(parentId, (subtaskCounts.get(parentId) ?? 0) + 1);
  }

  const memberName = new Map(members.map((member) => [member.id, member.name]));

  const boardTasks: BoardTask[] = tasks.map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.due_date,
    assigneeName: task.assigned_to
      ? (memberName.get(task.assigned_to) ?? null)
      : null,
    subtaskCount: subtaskCounts.get(task.id) ?? 0,
  }));

  const doneCount = tasks.filter((task) => task.status === "done").length;
  const progressPct =
    tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / Delivery / Project</p>
          <h1 className={styles.title}>{project.name}</h1>
          <p className={styles.subtitle}>
            {[
              project.companies ? project.companies.name : "No client linked",
              project.start_date ? `starts ${project.start_date}` : null,
              project.due_date ? `due ${project.due_date}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={projectStatusBadge(project.status)}>
            {project.status}
          </span>
          <Link href="/control/projects" className={styles.btnGhost}>
            ← All projects
          </Link>
        </div>
      </header>

      {query.error && (
        <div className={styles.error}>
          Something went wrong saving. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        <div
          className={styles.linkRow}
          style={{ justifyContent: "space-between" }}
        >
          <span className={projectStatusBadge(project.status)}>
            {project.status}
          </span>
          <span className={styles.cardMeta}>
            {doneCount} of {tasks.length} tasks done · {progressPct}%
          </span>
        </div>
        <div className={styles.progressTrack} style={{ marginTop: 14 }}>
          <div
            className={styles.progressFill}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {project.description && (
          <p className={styles.subtitle} style={{ maxWidth: "none" }}>
            {project.description}
          </p>
        )}
      </section>

      <details className={styles.panel}>
        <summary
          className={styles.panelTitle}
          style={{ cursor: "pointer" }}
        >
          Edit project details
        </summary>
        <form
          action={updateProject}
          className={styles.form}
          style={{ marginTop: 16 }}
        >
          <input type="hidden" name="id" value={project.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Project name *</span>
              <input
                className={styles.input}
                name="name"
                defaultValue={project.name}
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Client company</span>
              <select
                className={styles.select}
                name="company_id"
                defaultValue={project.company_id ?? ""}
              >
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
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
                defaultValue={project.status}
              >
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Start date</span>
              <input
                className={styles.input}
                name="start_date"
                type="date"
                defaultValue={project.start_date ?? ""}
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Due date</span>
              <input
                className={styles.input}
                name="due_date"
                type="date"
                defaultValue={project.due_date ?? ""}
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea
              className={styles.textarea}
              name="description"
              defaultValue={project.description ?? ""}
            />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Save changes
            </button>
          </div>
        </form>
      </details>

      <section>
        <ProjectBoard projectId={project.id} tasks={boardTasks} />
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add a task</h2>
        <p className={styles.panelHint}>
          New tasks land on the board in the status you pick.
        </p>
        <form action={createTask} className={styles.form}>
          <input type="hidden" name="project_id" value={project.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Task title *</span>
              <input className={styles.input} name="title" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Status</span>
              <select className={styles.select} name="status" defaultValue="todo">
                {TASK_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Priority</span>
              <select
                className={styles.select}
                name="priority"
                defaultValue="medium"
              >
                {TASK_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Assignee</span>
              <select
                className={styles.select}
                name="assigned_to"
                defaultValue=""
              >
                <option value="">Unassigned</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Due date</span>
              <input className={styles.input} name="due_date" type="date" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Estimate (minutes)</span>
              <input
                className={styles.input}
                name="estimate_minutes"
                type="number"
                min="0"
                step="15"
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Add task
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
