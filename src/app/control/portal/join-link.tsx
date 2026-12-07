"use client";

import styles from "../ui/ui.module.css";

/**
 * Read-only join-link field: selects its whole value on focus
 * so the admin can copy it in one go (no email is ever sent —
 * links are shared manually).
 */
export default function JoinLink({
  origin,
  token,
}: {
  origin: string;
  token: string;
}) {
  const url = `${origin}/portal/join/${token}`;
  return (
    <input
      className={styles.input}
      readOnly
      value={url}
      aria-label="Portal join link"
      style={{ minWidth: 260, fontSize: 12.5 }}
      onFocus={(event) => event.currentTarget.select()}
    />
  );
}
