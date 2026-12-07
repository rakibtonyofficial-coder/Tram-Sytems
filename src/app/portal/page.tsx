import Link from "next/link";
import {
  formatPortalDate,
  getPortalOverview,
  getPortalProjects,
  portalClientLabel,
  portalProgress,
} from "@/lib/portal";
import { formatMoney } from "@/lib/control/invoicing";
import PortalShell, { projectStatusBadge } from "./portal-shell";
import styles from "./portal.module.css";

// Reads the session and portal RPCs on every request.
export const instant = false;

export default async function PortalOverviewPage() {
  const [overview, projects] = await Promise.all([
    getPortalOverview(),
    getPortalProjects(),
  ]);

  return (
    <PortalShell>
      {!overview ? null : (
        <>
          <div className={styles.titleRow}>
            <div>
              <h1 className={styles.pageTitle}>
                Welcome, {portalClientLabel(overview)}
              </h1>
              <p className={styles.pageSubtitle}>
                Here is where things stand with{" "}
                {overview.workspace_name ?? "your team"}.
              </p>
            </div>
            <Link href="/portal/requests" className={styles.btnPrimary}>
              New request
            </Link>
          </div>

          <div className={styles.stats}>
            <div className={styles.stat}>
              <p className={styles.statLabel}>Active projects</p>
              <p className={styles.statValue}>{overview.active_projects}</p>
              <p className={styles.statHint}>currently in progress</p>
            </div>
            <div className={styles.stat}>
              <p className={styles.statLabel}>Outstanding balance</p>
              {overview.outstanding.length === 0 ? (
                <>
                  <p className={styles.statValue}>
                    {formatMoney(0, "EUR")}
                  </p>
                  <p className={styles.statHint}>nothing due right now</p>
                </>
              ) : (
                <>
                  <p className={styles.statValue}>
                    {formatMoney(
                      overview.outstanding[0].balance_cents,
                      overview.outstanding[0].currency
                    )}
                  </p>
                  <p className={styles.statHint}>
                    {overview.outstanding.length > 1
                      ? `plus ${overview.outstanding
                          .slice(1)
                          .map((b) => formatMoney(b.balance_cents, b.currency))
                          .join(", ")} · `
                      : ""}
                    {overview.next_due_date
                      ? `next due ${formatPortalDate(overview.next_due_date)}`
                      : "across your open invoices"}
                  </p>
                </>
              )}
            </div>
            <div className={styles.stat}>
              <p className={styles.statLabel}>Open requests</p>
              <p className={styles.statValue}>{overview.open_requests}</p>
              <p className={styles.statHint}>waiting on or with your team</p>
            </div>
          </div>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Your projects</h2>
            <p className={styles.panelHint}>
              Progress is counted from the tasks your team is working on.
            </p>
            {!projects || projects.length === 0 ? (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>No projects yet</p>
                <p className={styles.emptyText}>
                  When your team starts a project for you, it will appear here
                  with live progress.
                </p>
              </div>
            ) : (
              projects.slice(0, 4).map((project) => {
                const progress = portalProgress(project);
                return (
                  <div key={project.id} style={{ marginBottom: 18 }}>
                    <div className={styles.listRow} style={{ borderBottom: "none", paddingBottom: 6 }}>
                      <div className={styles.rowMain}>
                        <Link
                          href={`/portal/projects/${project.id}`}
                          className={styles.rowTitle}
                        >
                          {project.name}
                        </Link>
                        <div className={styles.rowMeta}>
                          {project.manager_name
                            ? `Managed by ${project.manager_name}`
                            : "Your project team"}
                          {project.due_date
                            ? ` · due ${formatPortalDate(project.due_date)}`
                            : ""}
                        </div>
                      </div>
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
                      </span>
                      <span>{progress}%</span>
                    </div>
                  </div>
                );
              })
            )}
            {projects && projects.length > 4 && (
              <Link href="/portal/projects" className={styles.btnGhost}>
                View all projects
              </Link>
            )}
          </section>
        </>
      )}
    </PortalShell>
  );
}
