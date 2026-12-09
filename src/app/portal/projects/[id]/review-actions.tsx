"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decidePortalReview } from "../../actions";
import styles from "../../portal.module.css";

/**
 * Approve / request-changes controls for one pending
 * deliverable review. A comment is optional for approval
 * and required for requesting changes (enforced again by
 * the decide_portal_review RPC).
 */
export default function ReviewActions({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  function decide(decision: "approved" | "changes_requested") {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await decidePortalReview(
        reviewId,
        decision,
        comment.trim()
      );
      if (result.ok) {
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div style={{ marginTop: 12 }}>
      {error && <div className={styles.error}>{error}</div>}
      <label className={styles.field}>
        <span className={styles.label}>
          Your comment (required if you request changes)
        </span>
        <textarea
          className={styles.textarea}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Anything your team should know…"
          maxLength={2000}
        />
      </label>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className={styles.btnPrimary}
          disabled={pending}
          onClick={() => decide("approved")}
        >
          {pending ? "Saving…" : "Approve"}
        </button>
        <button
          type="button"
          className={styles.btnGhost}
          disabled={pending}
          onClick={() => decide("changes_requested")}
        >
          Request changes
        </button>
      </div>
    </div>
  );
}
