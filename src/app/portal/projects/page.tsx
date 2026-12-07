import Link from "next/link";
import {
  formatPortalDate,
  getPortalProjects,
  portalProgress,
} from "@/lib/portal";
import PortalShell, { projectStatusBadge } from "../portal-shell";
import styles from "../portal.module.css";

export const instant = false;

export default async function PortalProjectsPage() {
  const projects = await getPortalProjects();

  return (
    <PortalShell>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.pageTitle}>Projects</h1>
          <p className={styles.pageSubtitle}>
            Every project your team is running for you, with live progress.
          </p>
        </div>
      </div>

      {!projects || projects.length === 0 ? (
        <section className={styles.panel}>
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No projects yet</p>
            <p className={styles.emptyText}>
              When your team starts a project for you, it will appear here.
            </p>
          </div>
        </section>
      ) : (
        projects.map((project) => {
          const progress = portalProgress(project);
          return (
            <Link
              key={project.id}
              href={`/portal/projects/${project.id}`}
              className={styles.projectCard}
            >
              <div className={styles.projectCardHead}>
                <span className={styles.projectCardName}>{project.name}</span>
                <span className={projectStatusBadge(project.status)}>
                  {project.status.replace(/_/g, " ")}
                </span>
              </div>
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className={styles.progressMeta}>
                <span>
                  {project.tasks_done} of {project.tasks_total} tasks done
                  {project.manager_name
                    ? ` · managed by ${project.manager_name}`
                    : ""}
                  {project.due_date
                    ? ` · due ${formatPortalDate(project.due_date)}`
                    : ""}
                </span>
                <span>{progress}%</span>
              </div>
            </Link>
          );
        })
      )}
    </PortalShell>
  );
}
