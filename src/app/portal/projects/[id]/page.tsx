import Link from "next/link";
import {
  formatFileSize,
  formatPortalDate,
  formatPortalDateTime,
  getPortalOverview,
  getPortalProject,
  getPortalProjectFiles,
  getPortalProjectReviews,
  portalProgress,
  type PortalReview,
} from "@/lib/portal";
import PortalShell, {
  humanStatus,
  projectStatusBadge,
  taskStatusBadge,
} from "../../portal-shell";
import PortalFileUploadForm from "./file-upload-form";
import ReviewActions from "./review-actions";
import styles from "../../portal.module.css";

function reviewStatusBadge(review: PortalReview): string {
  if (review.status === "approved") return `${styles.badge} ${styles.badgeGreen}`;
  if (review.status === "changes_requested")
    return `${styles.badge} ${styles.badgeRed}`;
  return `${styles.badge} ${styles.badgeAmber}`;
}

function reviewStatusLabel(review: PortalReview): string {
  if (review.status === "approved") return "Approved";
  if (review.status === "changes_requested") return "Changes requested";
  return "Waiting for you";
}

export const instant = false;

export default async function PortalProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const overview = await getPortalOverview();
  const project = overview ? await getPortalProject(id) : null;
  // Portal-upgrade data (migration 20261210110000). Both are
  // null until the migration runs — the page then renders the
  // pre-upgrade files section and no reviews section.
  const [projectFiles, reviews] = project
    ? await Promise.all([
        getPortalProjectFiles(id),
        getPortalProjectReviews(id),
      ])
    : [null, null];

  if (!project) {
    // No access at all → the shell renders the sign-in / no-access
    // state. Access but an unknown project → an in-portal message
    // (never another client's project, never a bare 404).
    return (
      <PortalShell>
        {overview && (
          <section className={styles.panel}>
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>Project not available</p>
              <p className={styles.emptyText}>
                This project does not exist on your portal.{" "}
                <Link href="/portal/projects" className={styles.rowTitle}>
                  Back to your projects
                </Link>
              </p>
            </div>
          </section>
        )}
      </PortalShell>
    );
  }

  const progress = portalProgress(project);

  return (
    <PortalShell>
      <p className={styles.muted} style={{ marginTop: 0 }}>
        <Link href="/portal/projects" className={styles.rowTitle}>
          ← All projects
        </Link>
      </p>

      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.pageTitle}>{project.name}</h1>
          <p className={styles.pageSubtitle}>
            {project.manager_name
              ? `Managed by ${project.manager_name}`
              : "Your project team"}
            {project.start_date
              ? ` · started ${formatPortalDate(project.start_date)}`
              : ""}
            {project.due_date
              ? ` · due ${formatPortalDate(project.due_date)}`
              : ""}
          </p>
        </div>
        <span className={projectStatusBadge(project.status)}>
          {project.status.replace(/_/g, " ")}
        </span>
      </div>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Progress</h2>
        <p className={styles.panelHint}>
          {project.tasks_done} of {project.tasks_total} tasks completed.
        </p>
        <div className={styles.progressTrack}>
          <div
            className={styles.progressFill}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className={styles.progressMeta}>
          <span>Overall progress</span>
          <span>{progress}%</span>
        </div>
        {project.description && (
          <>
            <hr
              style={{
                border: "none",
                borderTop: "1px solid var(--p-border)",
                margin: "16px 0",
              }}
            />
            <p className={styles.description}>{project.description}</p>
          </>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Milestones</h2>
        <p className={styles.panelHint}>The big checkpoints on this project.</p>
        {project.milestones.length === 0 ? (
          <p className={styles.muted}>No milestones have been set yet.</p>
        ) : (
          project.milestones.map((milestone) => (
            <div key={milestone.id} className={styles.listRow}>
              <div className={styles.rowMain}>
                <span className={styles.rowTitle}>{milestone.name}</span>
                <div className={styles.rowMeta}>
                  {milestone.due_date
                    ? `Due ${formatPortalDate(milestone.due_date)}`
                    : "No due date"}
                </div>
              </div>
              <span
                className={
                  milestone.completed
                    ? `${styles.badge} ${styles.badgeGreen}`
                    : styles.badge
                }
              >
                {milestone.completed ? "Completed" : "Upcoming"}
              </span>
            </div>
          ))
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Tasks</h2>
        <p className={styles.panelHint}>
          What the team is working on, in order.
        </p>
        {project.tasks.length === 0 ? (
          <p className={styles.muted}>No tasks on this project yet.</p>
        ) : (
          project.tasks.map((task) => (
            <div key={task.id} className={styles.listRow}>
              <div
                className={`${styles.rowMain} ${task.is_subtask ? styles.subtask : ""}`}
              >
                <span className={styles.rowTitle} style={{ fontWeight: 500 }}>
                  {task.title}
                </span>
                {task.due_date && (
                  <div className={styles.rowMeta}>
                    Due {formatPortalDate(task.due_date)}
                  </div>
                )}
              </div>
              <span className={taskStatusBadge(task.status)}>
                {humanStatus(task.status)}
              </span>
            </div>
          ))
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Files</h2>
        <p className={styles.panelHint}>
          Files shared on this project — from your team and from you.
        </p>
        {projectFiles ? (
          <>
            {projectFiles.files.length === 0 ? (
              <p className={styles.muted}>No files on this project yet.</p>
            ) : (
              projectFiles.files.map((file) => (
                <div key={file.id} className={styles.listRow}>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle} style={{ fontWeight: 500 }}>
                      {file.name}
                    </span>
                    <div className={styles.rowMeta}>
                      {file.from_client ? "Uploaded by you" : "From your team"}{" "}
                      · {formatPortalDate(file.created_at.slice(0, 10))}
                    </div>
                  </div>
                  <span className={styles.muted}>
                    {formatFileSize(file.size_bytes)}
                  </span>
                  <a
                    href={`/portal/files/${file.id}`}
                    className={styles.btnGhost}
                  >
                    Download
                  </a>
                </div>
              ))
            )}
            <PortalFileUploadForm projectId={project.id} />
          </>
        ) : project.files.length === 0 ? (
          <p className={styles.muted}>No files on this project yet.</p>
        ) : (
          <>
            {project.files.map((file) => (
              <div key={file.id} className={styles.listRow}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle} style={{ fontWeight: 500 }}>
                    {file.name}
                  </span>
                  <div className={styles.rowMeta}>
                    Added {formatPortalDate(file.created_at.slice(0, 10))}
                  </div>
                </div>
                <span className={styles.muted}>
                  {formatFileSize(file.size_bytes)}
                </span>
              </div>
            ))}
            <div className={styles.notice} style={{ marginTop: 14 }}>
              Downloads are not available in the portal yet — if you need any
              of these files, send a request and your team will share a
              download link.
            </div>
          </>
        )}
      </section>

      {reviews !== null && (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>For your review</h2>
          <p className={styles.panelHint}>
            Work your team has sent you to approve. Approving — or asking for
            changes — lets them know right away.
          </p>
          {reviews.length === 0 ? (
            <p className={styles.muted}>
              Nothing is waiting for your review right now.
            </p>
          ) : (
            reviews.map((review) => (
              <div key={review.id} className={styles.listRow}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>{review.title}</span>
                  <div className={styles.rowMeta}>
                    Sent {formatPortalDateTime(review.created_at)}
                    {review.task_title ? ` · for task “${review.task_title}”` : ""}
                  </div>
                  {review.note && (
                    <p className={styles.description} style={{ marginTop: 8 }}>
                      {review.note}
                    </p>
                  )}
                  {review.status !== "pending" && review.client_comment && (
                    <p className={styles.description} style={{ marginTop: 8 }}>
                      Your comment: {review.client_comment}
                    </p>
                  )}
                  {review.status === "pending" && (
                    <ReviewActions reviewId={review.id} />
                  )}
                </div>
                <span className={reviewStatusBadge(review)}>
                  {reviewStatusLabel(review)}
                </span>
              </div>
            ))
          )}
        </section>
      )}
    </PortalShell>
  );
}
