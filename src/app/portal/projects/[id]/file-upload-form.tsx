"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { uploadPortalFile } from "../../actions";
import styles from "../../portal.module.css";

/**
 * Portal file upload. Submits through the inline action
 * (storage upload under the client's own session + RPC
 * registration): the button shows its pending state, the
 * result is confirmed in place, and the file list refreshes
 * via router.refresh().
 */
export default function PortalFileUploadForm({
  projectId,
}: {
  projectId: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError(null);
    setSent(false);
    startTransition(async () => {
      const result = await uploadPortalFile(projectId, formData);
      if (result.ok) {
        form.reset();
        setSent(true);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form ref={formRef} onSubmit={submit} className={styles.form} style={{ marginTop: 16 }}>
      {error && <div className={styles.error}>{error}</div>}
      {sent && (
        <div className={styles.success}>
          File uploaded — your team can see it on the project now.
        </div>
      )}
      <label className={styles.field}>
        <span className={styles.label}>Add a file to this project (max 10 MB)</span>
        <input className={styles.input} type="file" name="file" required />
      </label>
      <div>
        <button type="submit" className={styles.btnPrimary} disabled={pending}>
          {pending ? "Uploading…" : "Upload file"}
        </button>
      </div>
    </form>
  );
}
