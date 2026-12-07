"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitPortalRequest } from "../actions";
import styles from "../portal.module.css";

type ProjectOption = { id: string; name: string };

/**
 * New-request form. Submits through the inline action (which
 * calls the atomic submit_portal_request RPC): the button
 * shows its pending state instantly, success is confirmed in
 * place, and the list below refreshes via router.refresh().
 */
export default function RequestForm({
  projects,
}: {
  projects: ProjectOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (projects.length === 0) {
    return (
      <div className={styles.notice}>
        Requests are attached to a project, and you do not have any projects
        yet. Once your team starts one for you, you will be able to send
        requests here.
      </div>
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setSent(false);
    startTransition(async () => {
      const result = await submitPortalRequest(
        projectId,
        title.trim(),
        details.trim()
      );
      if (result.ok) {
        setTitle("");
        setDetails("");
        setSent(true);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      {error && <div className={styles.error}>{error}</div>}
      {sent && (
        <div className={styles.success}>
          Request sent — your team has been notified and will pick it up as a
          task on the project.
        </div>
      )}
      <label className={styles.field}>
        <span className={styles.label}>Project</span>
        <select
          className={styles.select}
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          required
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span className={styles.label}>What do you need?</span>
        <input
          className={styles.input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Update the homepage banner"
          required
          maxLength={200}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>Details</span>
        <textarea
          className={styles.textarea}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          placeholder="Anything that will help the team — links, deadlines, examples…"
        />
      </label>
      <div>
        <button type="submit" className={styles.btnPrimary} disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </button>
      </div>
    </form>
  );
}
