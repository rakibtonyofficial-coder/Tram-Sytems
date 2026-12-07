"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logSignUpError, signUpErrorCode } from "@/lib/supabase/auth-errors";

/**
 * Portal auth + invite actions. Sign-in / sign-up mirror the
 * control login actions (redirect with an error code in the
 * query string), with two portal twists: `next` says where to
 * land on success (usually /portal, or back on the join page
 * so the invite can be accepted), and `back` says where to
 * return on failure. Both are restricted to local paths.
 */

function safePath(value: FormDataEntryValue | null, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

function withParam(path: string, key: string, value: string): string {
  const joiner = path.includes("?") ? "&" : "?";
  return `${path}${joiner}${key}=${encodeURIComponent(value)}`;
}

export async function portalSignIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safePath(formData.get("next"), "/portal");
  const back = safePath(formData.get("back"), "/portal/login");

  if (!email || !password) {
    redirect(withParam(back, "error", "missing-fields"));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(withParam(back, "error", "invalid-credentials"));
  }

  redirect(next);
}

export async function portalSignUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();
  const next = safePath(formData.get("next"), "/portal");
  const back = safePath(formData.get("back"), "/portal/login");

  if (!email || !password) {
    redirect(withParam(back, "error", "missing-fields"));
  }

  if (password.length < 8) {
    redirect(withParam(back, "error", "weak-password"));
  }

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin") ?? "http://localhost:3000";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });

  if (error) {
    logSignUpError("portalSignUp", error);
    redirect(withParam(back, "error", signUpErrorCode(error)));
  }

  if (data.session) {
    redirect(next);
  }

  redirect(withParam(back, "message", "check-email"));
}

export async function portalSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/portal/login");
}

export async function acceptPortalInvite(formData: FormData) {
  const token = formData.get("token");
  if (typeof token !== "string" || token.length === 0) {
    redirect("/portal/login");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_portal_invite", {
    p_token: token,
  });

  const payload =
    !error && data && typeof data === "object"
      ? (data as { ok?: boolean; error?: string })
      : null;

  if (payload?.ok) {
    redirect("/portal");
  }

  const code = payload?.error ?? "not_found";
  redirect(`/portal/join/${token}?error=${encodeURIComponent(code)}`);
}

export type SubmitRequestResult =
  | { ok: true }
  | { ok: false; error: string };

const REQUEST_ERRORS: Record<string, string> = {
  title_required: "Please give your request a title.",
  project_not_found:
    "That project is not available on your portal. Please pick one of your projects.",
  no_access: "Your portal access is no longer active. Please contact your team.",
  not_signed_in: "Your session has expired. Please sign in again.",
};

/**
 * Inline action for the portal request form: calls the atomic
 * submit_portal_request RPC (request row + real task + team
 * notifications). Never redirects — the form shows the result.
 */
export async function submitPortalRequest(
  projectId: string,
  title: string,
  details: string
): Promise<SubmitRequestResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_portal_request", {
    p_project_id: projectId,
    p_title: title,
    p_details: details,
  });

  if (error) {
    return { ok: false, error: "Could not send your request. Please try again." };
  }

  const payload =
    data && typeof data === "object"
      ? (data as { ok?: boolean; error?: string })
      : null;

  if (payload?.ok) {
    return { ok: true };
  }

  return {
    ok: false,
    error:
      (payload?.error && REQUEST_ERRORS[payload.error]) ??
      "Could not send your request. Please try again.",
  };
}
