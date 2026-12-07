/**
 * Shared sign-up failure handling for both auth surfaces (the
 * control login and the client portal). Previously each sign-up
 * action swallowed the real Supabase error and redirected with
 * one generic `signup-failed` code, which made very different
 * problems — sign-ups disabled on the project, the confirmation
 * email failing to send, a rejected redirect URL — look
 * identical. Now the full provider error is logged server-side
 * and the user is routed to a specific, actionable code.
 */

export type SignUpErrorLike = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
};

/** Log the full provider error so the real cause is never lost. */
export function logSignUpError(source: string, error: SignUpErrorLike): void {
  console.error(`[auth] sign-up failed (${source})`, {
    name: error.name,
    code: error.code,
    status: error.status,
    message: error.message,
  });
}

/**
 * Map a Supabase sign-up error to one of the app's stable
 * `?error=` codes. Checks run most-specific first; anything
 * unrecognised falls back to the generic `signup-failed`.
 */
export function signUpErrorCode(error: SignUpErrorLike): string {
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();

  if (
    code === "signup_disabled" ||
    message.includes("signups not allowed") ||
    message.includes("signups are disabled") ||
    message.includes("signup is disabled")
  ) {
    return "signups-disabled";
  }

  if (
    code === "email_address_not_authorized" ||
    message.includes("error sending confirmation email") ||
    message.includes("error sending invite email") ||
    message.includes("smtp")
  ) {
    return "email-send-failed";
  }

  if (message.includes("redirect")) {
    return "invalid-redirect";
  }

  if (code.includes("password") || message.includes("password")) {
    return "weak-password";
  }

  return "signup-failed";
}
