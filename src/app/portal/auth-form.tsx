"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { portalSignIn, portalSignUp } from "./actions";
import styles from "./portal.module.css";

export const PORTAL_AUTH_ERRORS: Record<string, string> = {
  "missing-fields": "Please enter your email and password.",
  "invalid-credentials":
    "That email and password did not match. Please check them and try again.",
  "weak-password": "Please choose a password of at least 8 characters.",
  "signups-disabled":
    "New account creation is currently turned off. Please contact the team who invited you.",
  "email-send-failed":
    "We could not send the confirmation email just now. Please wait a few minutes and try again.",
  "invalid-redirect":
    "This sign-up link is not configured correctly. Please contact the team who invited you.",
  "signup-failed":
    "We could not create your account. If you already have one, sign in instead.",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={styles.btnPrimary} disabled={pending}>
      {pending ? "Please wait…" : label}
    </button>
  );
}

/**
 * Email/password form for the portal. Sign-in is always
 * available; sign-up appears when `allowSignUp` is set (the
 * invite-join page). `next` / `back` steer the redirect-based
 * actions in ./actions.
 */
export default function PortalAuthForm({
  next,
  back,
  allowSignUp = false,
  error,
  message,
}: {
  next: string;
  back: string;
  allowSignUp?: boolean;
  error?: string;
  message?: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const signingUp = allowSignUp && mode === "signup";

  return (
    <>
      {error && (
        <div className={styles.error} style={{ marginBottom: 16 }}>
          {PORTAL_AUTH_ERRORS[error] ?? "Something went wrong. Please try again."}
        </div>
      )}
      {message === "check-email" && (
        <div className={styles.success} style={{ marginBottom: 16 }}>
          Account created — please check your email to confirm it, then come
          back to this page and sign in.
        </div>
      )}
      <form
        action={signingUp ? portalSignUp : portalSignIn}
        className={styles.form}
      >
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="back" value={back} />
        {signingUp && (
          <label className={styles.field}>
            <span className={styles.label}>Your name</span>
            <input
              className={styles.input}
              name="fullName"
              type="text"
              autoComplete="name"
              placeholder="Jane Smith"
            />
          </label>
        )}
        <label className={styles.field}>
          <span className={styles.label}>Email</span>
          <input
            className={styles.input}
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@company.com"
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Password</span>
          <input
            className={styles.input}
            name="password"
            type="password"
            autoComplete={signingUp ? "new-password" : "current-password"}
            required
          />
        </label>
        <SubmitButton label={signingUp ? "Create account" : "Sign in"} />
      </form>
      {allowSignUp && (
        <p className={styles.authSwitch}>
          {signingUp ? (
            <>
              Already have an account?{" "}
              <button type="button" onClick={() => setMode("signin")}>
                Sign in
              </button>
            </>
          ) : (
            <>
              New here?{" "}
              <button type="button" onClick={() => setMode("signup")}>
                Create your account
              </button>
            </>
          )}
        </p>
      )}
    </>
  );
}
