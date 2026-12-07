import {
  formatPortalDateTime,
  getPortalProjects,
  getPortalRequests,
} from "@/lib/portal";
import PortalShell, { humanStatus, taskStatusBadge } from "../portal-shell";
import RequestForm from "./request-form";
import styles from "../portal.module.css";

export const instant = false;

export default async function PortalRequestsPage() {
  const [requests, projects] = await Promise.all([
    getPortalRequests(),
    getPortalProjects(),
  ]);

  const projectOptions = (projects ?? []).map((project) => ({
    id: project.id,
    name: project.name,
  }));

  return (
    <PortalShell>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.pageTitle}>Requests</h1>
          <p className={styles.pageSubtitle}>
            Ask your team for something — every request becomes a task on the
            project, and you can follow its status here.
          </p>
        </div>
      </div>

      <section className={styles.panel} id="new">
        <h2 className={styles.panelTitle}>New request</h2>
        <p className={styles.panelHint}>
          Your team is notified as soon as you send it.
        </p>
        <RequestForm projects={projectOptions} />
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Your requests</h2>
        <p className={styles.panelHint}>
          Status comes live from the task your request created.
        </p>
        {!requests || requests.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No requests yet</p>
            <p className={styles.emptyText}>
              Requests you send will appear here with their progress.
            </p>
          </div>
        ) : (
          requests.map((request) => (
            <div key={request.id} className={styles.listRow}>
              <div className={styles.rowMain}>
                <span className={styles.rowTitle}>{request.title}</span>
                <div className={styles.rowMeta}>
                  {request.project_name ?? "Project"} · sent{" "}
                  {formatPortalDateTime(request.created_at)}
                </div>
                {request.details && (
                  <div
                    className={styles.rowMeta}
                    style={{ whiteSpace: "pre-wrap", marginTop: 4 }}
                  >
                    {request.details}
                  </div>
                )}
              </div>
              <span className={taskStatusBadge(request.task_status)}>
                {humanStatus(request.task_status)}
              </span>
            </div>
          ))
        )}
      </section>
    </PortalShell>
  );
}
