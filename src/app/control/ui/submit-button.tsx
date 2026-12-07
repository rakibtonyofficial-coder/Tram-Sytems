"use client";

import { useFormStatus } from "react-dom";
import styles from "./ui.module.css";

/**
 * Submit button for server-action forms that protects against
 * double submits: while the form's action is pending it disables
 * itself (a second click can no longer create a duplicate record)
 * and swaps its label for the pending label. Must be rendered
 * inside the <form> it submits — useFormStatus reads that form's
 * state. Defaults to the kit's primary button styling.
 */
export default function SubmitButton({
  label,
  pendingLabel = "Saving…",
  className,
  disabled = false,
}: {
  label: string;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  const isDisabled = pending || disabled;

  return (
    <button
      type="submit"
      disabled={isDisabled}
      aria-disabled={isDisabled}
      className={className ?? styles.btnPrimary}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
