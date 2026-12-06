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
import {
  addComment,
  addDependency,
  createTask,
  logTime,
  updateTask,
} from "../../actions";
import styles from "../../../../crm/crm.module.css";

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

  const totalMinutes = timeEntries.reduce((sum, entry) => sum + entry.minutes, 0);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className={styles.shell}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / Delivery / Task</p>
          <h1 className={styles.title}>{task.title}</h1>
          <p className={styles.subtitle}>
            in {project.name} · {statusLabel(task.status)} · {task.priority} priority
            {task.due_date ? ` · due ${task.due_date}` : ""}
          </p>
        </div>
      </div>
      <nav className={styles.nav}>
        <Link href={`/control/projects/${project.id}`}>← Back to project</Link>
        <Link href="/control/projects">Projects</Link>
        <Link href="/control/tasks">My Work</Link>
        <Link href="/control/crm/contacts">Contacts</Link>
      </nav>

      {query.error && (
        <div className={styles.notice}>
          Something went wrong saving. Please check the fields and try again.
        </div>
      )}

      <div className={styles.twoCol}>
        <div>
          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Details</h2>
            <form action={updateTask}>
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  Title *
                  <input
                    className={styles.input}
                    name="title"
                    defaultValue={task.title}
                    required
                  />
                </label>
                <label className={styles.field}>
                  Status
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
                <label className={styles.field}>
                  Priority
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
                  Assignee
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
                <label className={styles.field}>
                  Start date
                  <input
                    className={styles.input}
                    name="start_date"
                    type="date"
                    defaultValue={task.start_date ?? ""}
                  />
                </label>
                <label className={styles.field}>
                  Due date
                  <input
                    className={styles.input}
                    name="due_date"
                    type="date"
                    defaultValue={task.due_date ?? ""}
                  />
                </label>
                <label className={styles.field}>
                  Estimate (minutes)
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
              <label className={styles.field} style={{ marginBottom: 12 }}>
                Description
                <textarea
                  className={styles.textarea}
                  name="description"
                  defaultValue={task.description ?? ""}
                />
              </label>
              <button type="submit" className={styles.button}>
                Save changes
              </button>
            </form>
            {task.estimate_minutes != null && (
              <p className={styles.muted} style={{ margin: "12px 0 0" }}>
                Estimated {formatMinutes(task.estimate_minutes)} · logged{" "}
                {formatMinutes(totalMinutes)}
              </p>
            )}
          </section>

          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Subtasks</h2>
            {subtasks.length === 0 ? (
              <p className={styles.muted}>
                No subtasks yet. Break this task down below.
              </p>
            ) : (
              subtasks.map((subtask) => (
                <p key={subtask.id} style={{ margin: "8px 0" }}>
                  <Link
                    href={`/control/projects/${project.id}/tasks/${subtask.id}`}
                    style={{ color: "#fff", fontWeight: 600 }}
                  >
                    {subtask.title}
                  </Link>{" "}
                  <span className={styles.badge}>{statusLabel(subtask.status)}</span>{" "}
                  <span className={styles.muted}>
                    {personName(subtask.assigned_to)}
                    {subtask.due_date ? ` · due ${subtask.due_date}` : ""}
                  </span>
                </p>
              ))
            )}

            <form action={createTask} style={{ marginTop: 16 }}>
              <input type="hidden" name="project_id" value={project.id} />
              <input type="hidden" name="parent_id" value={task.id} />
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  New subtask *
                  <input className={styles.input} name="title" required />
                </label>
                <label className={styles.field}>
                  Priority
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
                  Assignee
                  <select className={styles.select} name="assigned_to" defaultValue="">
                    <option value="">Unassigned</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  Due date
                  <input className={styles.input} name="due_date" type="date" />
                </label>
              </div>
              <button type="submit" className={styles.buttonSecondary}>
                Add subtask
              </button>
            </form>
          </section>

          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Blocked by</h2>
            {dependencies.length === 0 ? (
              <p className={styles.muted}>
                This task is not waiting on anything else.
              </p>
            ) : (
              dependencies.map((dependency) => (
                <p key={dependency.id} style={{ margin: "8px 0" }}>
                  <Link
                    href={`/control/projects/${project.id}/tasks/${dependency.id}`}
                    style={{ color: "#fff", fontWeight: 600 }}
                  >
                    {dependency.title}
                  </Link>{" "}
                  <span className={styles.badge}>
                    {statusLabel(dependency.status)}
                  </span>
                </p>
              ))
            )}

            {dependencyCandidates.length > 0 && (
              <form action={addDependency} style={{ marginTop: 16 }}>
                <input type="hidden" name="task_id" value={task.id} />
                <input type="hidden" name="project_id" value={project.id} />
                <div className={styles.toolbar} style={{ marginBottom: 0 }}>
                  <select
                    className={styles.select}
                    name="depends_on_task_id"
                    defaultValue={dependencyCandidates[0].id}
                    style={{ flex: "1 1 200px" }}
                  >
                    {dependencyCandidates.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.title}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className={styles.buttonSecondary}>
                    Add dependency
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>

        <div>
          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>
              Time logged · {formatMinutes(totalMinutes)}
            </h2>
            <form action={logTime} style={{ marginBottom: 18 }}>
              <input type="hidden" name="task_id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  Minutes *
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
                  Date
                  <input
                    className={styles.input}
                    name="logged_on"
                    type="date"
                    defaultValue={today}
                  />
                </label>
              </div>
              <label className={styles.field} style={{ marginBottom: 12 }}>
                Note
                <input
                  className={styles.input}
                  name="note"
                  placeholder="What did you work on?"
                />
              </label>
              <button type="submit" className={styles.buttonSecondary}>
                Log time
              </button>
            </form>

            {timeEntries.length === 0 ? (
              <p className={styles.muted}>No time logged on this task yet.</p>
            ) : (
              timeEntries.map((entry) => (
                <p key={entry.id} style={{ margin: "8px 0" }}>
                  <strong>{formatMinutes(entry.minutes)}</strong>{" "}
                  <span className={styles.muted}>
                    {personName(entry.user_id)} · {entry.logged_on}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </span>
                </p>
              ))
            )}
          </section>

          <section className={styles.panel}>
            <h2 style={{ marginTop: 0 }}>Comments</h2>
            {comments.length === 0 ? (
              <p className={styles.muted}>
                No comments yet. Start the thread below.
              </p>
            ) : (
              <div className={styles.timeline} style={{ marginBottom: 18 }}>
                {comments.map((comment) => (
                  <div key={comment.id} className={styles.timelineItem}>
                    <strong>{personName(comment.created_by)}</strong>
                    <span>{new Date(comment.created_at).toLocaleString()}</span>
                    <p>{comment.body}</p>
                  </div>
                ))}
              </div>
            )}

            <form action={addComment}>
              <input type="hidden" name="task_id" value={task.id} />
              <input type="hidden" name="project_id" value={project.id} />
              <label className={styles.field} style={{ marginBottom: 12 }}>
                Add a comment
                <textarea
                  className={styles.textarea}
                  name="body"
                  placeholder="Update, question, decision..."
                  required
                />
              </label>
              <button type="submit" className={styles.button}>
                Post comment
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
