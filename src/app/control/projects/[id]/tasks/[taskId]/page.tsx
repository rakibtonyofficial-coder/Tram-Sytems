import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Project,
  type Task,
  type TaskComment,
  type TimeEntry,
} from "@/types/control/projects";
import { entryMinutes } from "@/lib/control/people";
import {
  addComment,
  addDependency,
  createTask,
  logTime,
  updateTask,
} from "../../actions";
import styles from "../../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type MemberOption = { id: string; name: string };

function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

function statusLabel(status: Task["status"]): string {
  return TASK_STATUSES.find((item) => item.value === status)?.label ?? status;
}

function taskStatusBadge(status: Task["status"]): string {
  switch (status) {
    case "done":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "in_progress":
      return `${styles.badge} ${styles.badgePurple}`;
    case "review":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; taskId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id: projectId, taskId } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: taskData } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!taskData) notFound();
  const task = taskData as Task;

  const [
    { data: projectData },
    { data: subtaskData },
    { data: commentData },
    { data: timeData },
    { data: dependencyRows },
    { data: projectTaskRows },
    { data: memberRows },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select("*")
      .eq("parent_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("task_comments")
      .select("*")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase
      .from("time_entries")
      .select("*")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId)
      .order("logged_on", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("task_dependencies")
      .select("depends_on_task_id")
      .eq("task_id", taskId)
      .eq("workspace_id", workspaceId),
    supabase
      .from("tasks")
      .select("id, title, status")
      .eq("project_id", projectId)
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true }),
    supabase
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", workspaceId),
  ]);

  if (!projectData) notFound();
  const project = projectData as Project;

  const subtasks = (subtaskData ?? []) as Task[];
  const comments = (commentData ?? []) as TaskComment[];
  const timeEntries = (timeData ?? []) as TimeEntry[];
  const projectTasks = (projectTaskRows ?? []) as Pick<
    Task,
    "id" | "title" | "status"
  >[];

  const dependsOnIds = (dependencyRows ?? []).map(
    (row) => row.depends_on_task_id as string
  );
  const projectTaskById = new Map(projectTasks.map((item) => [item.id, item]));
  const dependencies = dependsOnIds
    .map((depId) => projectTaskById.get(depId))
    .filter((item): item is Pick<Task, "id" | "title" | "status"> => Boolean(item));
  const dependencyCandidates = projectTasks.filter(
    (item) => item.id !== taskId && !dependsOnIds.includes(item.id)
  );

  // Resolve display names for members, comment authors and time loggers.
  const memberIds = (memberRows ?? []).map((row) => row.user_id as string);
  const peopleIds = new Set<string>(memberIds);
  for (const comment of comments) peopleIds.add(comment.created_by);
  for (const entry of timeEntries) peopleIds.add(entry.user_id);
  if (task.assigned_to) peopleIds.add(task.assigned_to);
  for (const subtask of subtasks) {
    if (subtask.assigned_to) peopleIds.add(subtask.assigned_to);
  }

  const nameById = new Map<string, string>();
  if (peopleIds.size > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", [...peopleIds]);
    for (const profile of profileRows ?? []) {
      nameById.set(
        profile.id as string,
        (profile.full_name as string | null)?.trim() || "Team member"
      );
    }
  }

  const members: MemberOption[] = memberIds.map((memberId) => ({
    id: memberId,
    name: nameById.get(memberId) ?? "Team member",
  }));
  const personName = (userId: string | null): string =>
    userId ? (nameById.get(userId) ?? "Team member") : "Unassigned";

  // Logged total includes running timers at their elapsed
  // value (minutes IS NULL + started_at, the depth-migration
  // timer convention); started_at is not on the shared
  // TimeEntry type, so it is read defensively here.
  const totalMinutes = timeEntries.reduce(
    (sum, entry) =>
      sum +
      entryMinutes(
        entry as { minutes: number | null; started_at?: string | null },
        new Date().getTime()
      ),
    0
  );
  const today = new Date().toISOString().slice(0, 10);
  const timePct =
    task.estimate_minutes != null && task.estimate_minutes > 0
      ? Math.min(100, Math.round((totalMinutes / task.estimate_minutes) * 100))
      : 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery / Task</p>
          <h1 className={styles.title}>{task.title}</h1>
          <p className={styles.subtitle}>
            in {project.name} · {statusLabel(task.status)} · {task.priority}{" "}
            priority
            {task.due_date ? ` · due ${task.due_date}` : ""}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link
            href={`/control/projects/${project.id}`}
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            ← Back to project
          </Link>
          <Link
            href="/control/projects"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Projects
          </Link>
          <Link
            href="/control/tasks"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            My Work
          </Link>
          <Link
            href="/control/crm/contacts"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Contacts
          </Link>
        </div>
      </header>

      {query.error && (
        <div className={styles.error}>
          Something went wrong saving. Please check the fields and try again.
        </div>
      )}

      <div className={styles.grid2}>
        <div
          style={{ display: "flex", flexDirection: "column", gap: 22 }}
        >
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Details</h2>
            <p className={styles.panelHint}>
              Update the task, its owner and its schedule.
            </p>
            <form action={updateTask} className={styles.form}>
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Title *</span>
                  <input
                    className={styles.input}
                    name="title"
                    defaultValue={task.title}
                    required
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Status</span>
                  <select
                    className={styles.select}
                    name="status"
                    defaultValue={task.status}
                  >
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
                    defaultValue={task.priority}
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
                    defaultValue={task.assigned_to ?? ""}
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
                  <span className={styles.label}>Start date</span>
                  <input
                    className={styles.input}
                    name="start_date"
                    type="date"
                    defaultValue={task.start_date ?? ""}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Due date</span>
                  <input
                    className={styles.input}
                    name="due_date"
                    type="date"
                    defaultValue={task.due_date ?? ""}
                  />
                </label>
              </div>
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Estimate (minutes)</span>
                  <input
                    className={styles.input}
                    name="estimate_minutes"
                    type="number"
                    min="0"
                    step="15"
                    defaultValue={task.estimate_minutes ?? ""}
                  />
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Description</span>
                <textarea
                  className={styles.textarea}
                  name="description"
                  defaultValue={task.description ?? ""}
                />
              </label>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Save changes
                </button>
              </div>
            </form>
            {task.estimate_minutes != null && (
              <p className={styles.cardMeta} style={{ marginTop: 14 }}>
                Estimated {formatMinutes(task.estimate_minutes)} · logged{" "}
                {formatMinutes(totalMinutes)}
              </p>
            )}
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Subtasks</h2>
            <p className={styles.panelHint}>
              Break this task down into smaller pieces.
            </p>
            {subtasks.length === 0 ? (
              <p className={styles.cardMeta}>
                No subtasks yet. Break this task down below.
              </p>
            ) : (
              <div>
                {subtasks.map((subtask) => (
                  <div key={subtask.id} className={styles.listRow}>
                    <Link
                      href={`/control/projects/${project.id}/tasks/${subtask.id}`}
                      style={{
                        color: "var(--tc-text)",
                        fontWeight: 600,
                        fontSize: 13,
                        textDecoration: "none",
                      }}
                    >
                      {subtask.title}
                    </Link>
                    <span className={styles.linkRow}>
                      <span className={taskStatusBadge(subtask.status)}>
                        {statusLabel(subtask.status)}
                      </span>
                      <span className={styles.cardMeta}>
                        {personName(subtask.assigned_to)}
                        {subtask.due_date ? ` · due ${subtask.due_date}` : ""}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <form
              action={createTask}
              className={styles.form}
              style={{ marginTop: 18 }}
            >
              <input type="hidden" name="project_id" value={project.id} />
              <input type="hidden" name="parent_id" value={task.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>New subtask *</span>
                  <input className={styles.input} name="title" required />
                </label>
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
              </div>
              <div className={styles.formRow}>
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
                <label className={styles.field}>
                  <span className={styles.label}>Due date</span>
                  <input className={styles.input} name="due_date" type="date" />
                </label>
              </div>
              <div>
                <button type="submit" className={styles.btnGhost}>
                  Add subtask
                </button>
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Blocked by</h2>
            <p className={styles.panelHint}>
              Tasks this one is waiting on before it can move.
            </p>
            {dependencies.length === 0 ? (
              <p className={styles.cardMeta}>
                This task is not waiting on anything else.
              </p>
            ) : (
              <div>
                {dependencies.map((dependency) => (
                  <div key={dependency.id} className={styles.listRow}>
                    <Link
                      href={`/control/projects/${project.id}/tasks/${dependency.id}`}
                      style={{
                        color: "var(--tc-text)",
                        fontWeight: 600,
                        fontSize: 13,
                        textDecoration: "none",
                      }}
                    >
                      {dependency.title}
                    </Link>
                    <span className={taskStatusBadge(dependency.status)}>
                      {statusLabel(dependency.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {dependencyCandidates.length > 0 && (
              <form
                action={addDependency}
                className={styles.toolbar}
                style={{ marginTop: 18 }}
              >
                <input type="hidden" name="task_id" value={task.id} />
                <input type="hidden" name="project_id" value={project.id} />
                <select
                  className={`${styles.select} ${styles.grow}`}
                  name="depends_on_task_id"
                  defaultValue={dependencyCandidates[0].id}
                >
                  {dependencyCandidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.title}
                    </option>
                  ))}
                </select>
                <button type="submit" className={styles.btnGhost}>
                  Add dependency
                </button>
              </form>
            )}
          </section>
        </div>

        <div
          style={{ display: "flex", flexDirection: "column", gap: 22 }}
        >
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>
              Time logged · {formatMinutes(totalMinutes)}
            </h2>
            {task.estimate_minutes != null && task.estimate_minutes > 0 ? (
              <>
                <p className={styles.panelHint}>
                  Estimated {formatMinutes(task.estimate_minutes)} · logged{" "}
                  {formatMinutes(totalMinutes)} · {timePct}%
                </p>
                <div
                  className={styles.progressTrack}
                  style={{ marginBottom: 18 }}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${timePct}%` }}
                  />
                </div>
              </>
            ) : (
              <p className={styles.panelHint}>
                No estimate set on this task yet.
              </p>
            )}
            <form
              action={logTime}
              className={styles.form}
              style={{ marginBottom: 18 }}
            >
              <input type="hidden" name="task_id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Minutes *</span>
                  <input
                    className={styles.input}
                    name="minutes"
                    type="number"
                    min="1"
                    step="5"
                    required
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Date</span>
                  <input
                    className={styles.input}
                    name="logged_on"
                    type="date"
                    defaultValue={today}
                  />
                </label>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Note</span>
                <input
                  className={styles.input}
                  name="note"
                  placeholder="What did you work on?"
                />
              </label>
              <div>
                <button type="submit" className={styles.btnGhost}>
                  Log time
                </button>
              </div>
            </form>

            {timeEntries.length === 0 ? (
              <p className={styles.cardMeta}>
                No time logged on this task yet.
              </p>
            ) : (
              <div>
                {timeEntries.map((entry) => (
                  <div key={entry.id} className={styles.listRow}>
                    <span style={{ fontSize: 13 }}>
                      <strong>
                        {entry.minutes == null
                          ? "Timer running…"
                          : formatMinutes(entry.minutes)}
                      </strong>
                      {entry.note && (
                        <span className={styles.cardMeta}>
                          {" "}
                          · {entry.note}
                        </span>
                      )}
                    </span>
                    <span className={styles.cardMeta}>
                      {personName(entry.user_id)} · {entry.logged_on}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Comments</h2>
            <p className={styles.panelHint}>
              Updates, questions and decisions on this task.
            </p>
            {comments.length === 0 ? (
              <p className={styles.cardMeta}>
                No comments yet. Start the thread below.
              </p>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                  marginBottom: 18,
                }}
              >
                {comments.map((comment) => (
                  <div key={comment.id}>
                    <div className={styles.linkRow}>
                      <strong style={{ fontSize: 13 }}>
                        {personName(comment.created_by)}
                      </strong>
                      <span className={styles.cardMeta}>
                        {new Date(comment.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p style={{ margin: "6px 0 0", fontSize: 13 }}>
                      {comment.body}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <form action={addComment} className={styles.form}>
              <input type="hidden" name="task_id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <label className={styles.field}>
                <span className={styles.label}>Add a comment</span>
                <textarea
                  className={styles.textarea}
                  name="body"
                  placeholder="Update, question, decision..."
                  required
                />
              </label>
              <div>
                <button type="submit" className={styles.btnPrimary}>
                  Post comment
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
