import Link from "next/link";
import { loadWorkspaceMembers } from "@/lib/control/task-data";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  PROJECT_STATUSES_WIDE,
  type Project,
} from "@/types/control/projects";
import ComingSoonStrip from "../ui/coming-soon";
import ProjectsIndexClient, {
  type ProjectCardData,
} from "./projects-index-client";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProjectRow = Project & {
  companies: { name: string } | null;
  manager_id?: string | null;
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string; view?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const view = params.view === "board" ? "board" : "list";

  // The status filter offers the full widened set from the
  // projects-depth migration (PROJECT_STATUSES_WIDE in the shared
  // types — the legacy PROJECT_STATUSES list stays at five values
  // because other modules use it as the pre-migration fallback).
  const statusFilter =
    params.status &&
    (PROJECT_STATUSES_WIDE as readonly string[]).includes(params.status)
      ? params.status
      : "";

  let query = supabase
    .from("projects")
    .select("*, companies(name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  // These three datasets do not depend on each other. Fetch them in one
  // parallel wave so the page pays the latency of one database round trip,
  // not three sequential round trips.
  const [
    projectsResult,
    taskResult,
    companiesResult,
    membersResult,
    templateResult,
  ] = await Promise.all([
    query,
    supabase
      .from("tasks")
      .select("project_id, status")
      .eq("workspace_id", context.workspace.id)
      .is("parent_id", null),
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("name"),
    loadWorkspaceMembers(supabase, context.workspace.id),
    supabase
      .from("project_templates")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const { data, error } = projectsResult;
  const projects = (data ?? []) as ProjectRow[];
  const taskRows = taskResult.data;
  const companies = companiesResult.data;
  const templateRows = templateResult.data;

  const progress = new Map<string, { total: number; done: number }>();
  for (const row of taskRows ?? []) {
    const entry = progress.get(row.project_id) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (row.status === "done") entry.done += 1;
    progress.set(row.project_id, entry);
  }

  // Manager display names (for the card avatars) + the workspace's
  // templates (for the create panel's "Start from template" select).
  const memberNameById = new Map(
    membersResult.members.map((member) => [member.id, member.name])
  );
  const templates = (templateRows ?? []) as { id: string; name: string }[];

  const cardData: ProjectCardData[] = projects.map((project) => {
    const p = progress.get(project.id) ?? { total: 0, done: 0 };
    const managerId = project.manager_id ?? null;
    return {
      id: project.id,
      name: project.name,
      status: project.status as string,
      companyName: project.companies?.name ?? null,
      dueDate: project.due_date,
      managerId,
      managerName: managerId
        ? (memberNameById.get(managerId) ?? null)
        : null,
      total: p.total,
      done: p.done,
    };
  });

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Delivery</p>
          <h1 className={styles.title}>
            Projects, <em>delivered.</em>
          </h1>
          <p className={styles.subtitle}>
            {projects.length} project{projects.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/control/tasks" className={styles.btnGhost}>
            Open My Work →
          </Link>
        </div>
      </header>

      {error && (
        <div className={styles.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then
          reload this page.
        </div>
      )}
      {params.error && (
        <div className={styles.error}>
          Something went wrong saving that project. Please check the fields and
          try again.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <form method="get" className={styles.toolbar}>
            <input type="hidden" name="view" value={view} />
            <select
              className={styles.select}
              name="status"
              defaultValue={statusFilter}
            >
              <option value="">All statuses</option>
              {PROJECT_STATUSES_WIDE.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Filter
            </button>
          </form>
          <Link
            href={`/control/projects?view=${view}&status=archived`}
            className={
              statusFilter === "archived"
                ? `${styles.btnPrimary} ${styles.btnSmall}`
                : `${styles.btnGhost} ${styles.btnSmall}`
            }
          >
            Archived
          </Link>
          <span className={styles.grow} />
          <Link
            href={`/control/projects?view=list${
              statusFilter ? `&status=${statusFilter}` : ""
            }`}
            className={
              view === "list"
                ? `${styles.btnPrimary} ${styles.btnSmall}`
                : `${styles.btnGhost} ${styles.btnSmall}`
            }
          >
            List
          </Link>
          <Link
            href={`/control/projects?view=board${
              statusFilter ? `&status=${statusFilter}` : ""
            }`}
            className={
              view === "board"
                ? `${styles.btnPrimary} ${styles.btnSmall}`
                : `${styles.btnGhost} ${styles.btnSmall}`
            }
          >
            Board
          </Link>
        </div>
      </section>

      {!error && (
        <ProjectsIndexClient
          initialProjects={cardData}
          view={view}
          statusFilter={statusFilter}
          companies={(companies ?? []) as { id: string; name: string }[]}
          templates={templates}
        />
      )}

      <ComingSoonStrip />
    </div>
  );
}
