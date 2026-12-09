"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logSignUpError, signUpErrorCode } from "@/lib/supabase/auth-errors";
import { getPortalProjectFiles } from "@/lib/portal";
import {
  portalFileDisplayName,
  portalFileSizeProblem,
  portalStoragePath,
} from "@/lib/portal-files";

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

/* =========================================================
 * Portal upgrade actions (migration 20261210110000). Both
 * fail soft: when the migration has not been run, the RPCs
 * do not exist and the actions return a "not available yet"
 * result instead of throwing.
 * ========================================================= */

export type PortalActionResult = { ok: true } | { ok: false; error: string };

const FILE_ERRORS: Record<string, string> = {
  project_not_found: "That project is not available on your portal.",
  file_too_large: "That file is larger than 10 MB. Please choose a smaller file.",
  file_empty: "That file appears to be empty. Please choose another file.",
  name_required: "The file needs a name. Please try again.",
  invalid_path: "The upload could not be verified. Please try again.",
  no_access: "Your portal access is no longer active. Please contact your team.",
  not_signed_in: "Your session has expired. Please sign in again.",
};

/**
 * Inline action for the portal file upload form. The object
 * is uploaded with the client's own session (the portal
 * storage INSERT policy scopes the path to their projects),
 * then registered through the SECURITY DEFINER RPC, which
 * re-validates scope + path and writes the project_files
 * row. A failed registration removes the uploaded object so
 * no orphan is left behind.
 */
export async function uploadPortalFile(
  projectId: string,
  formData: FormData
): Promise<PortalActionResult> {
  const fileInfo = await getPortalProjectFiles(projectId);
  if (!fileInfo) {
    return {
      ok: false,
      error: "File uploads are not available yet. Please send a request instead.",
    };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Please choose a file to upload." };
  }

  const problem = portalFileSizeProblem(file.size);
  if (problem === "too_large") {
    return { ok: false, error: FILE_ERRORS.file_too_large };
  }
  if (problem === "empty") {
    return { ok: false, error: FILE_ERRORS.file_empty };
  }

  const supabase = await createClient();
  const storagePath = portalStoragePath(
    fileInfo.workspace_id,
    projectId,
    file.name
  );

  const { error: uploadError } = await supabase.storage
    .from("project-files")
    .upload(storagePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error: "The upload failed. Please check the file and try again.",
    };
  }

  const { data, error } = await supabase.rpc("register_portal_project_file", {
    p_project_id: projectId,
    p_name: portalFileDisplayName(file.name),
    p_storage_path: storagePath,
    p_size_bytes: file.size,
    p_content_type: file.type || null,
  });

  const payload =
    !error && data && typeof data === "object"
      ? (data as { ok?: boolean; error?: string })
      : null;

  if (!payload?.ok) {
    // Do not leave an orphaned object behind when the row fails.
    await supabase.storage.from("project-files").remove([storagePath]);
    return {
      ok: false,
      error:
        (payload?.error && FILE_ERRORS[payload.error]) ??
        "The upload could not be completed. Please try again.",
    };
  }

  return { ok: true };
}

const REVIEW_ERRORS: Record<string, string> = {
  already_decided: "This item has already been decided. Refresh the page to see the latest state.",
  comment_required: "Please add a comment telling your team what to change.",
  decision_invalid: "That decision is not valid. Please try again.",
  review_not_found: "That item is no longer available on your portal.",
  no_access: "Your portal access is no longer active. Please contact your team.",
  not_signed_in: "Your session has expired. Please sign in again.",
};

/**
 * Inline action for a deliverable decision: calls the
 * decide_portal_review RPC (scope check + pending check +
 * team notification all happen inside the RPC).
 */
export async function decidePortalReview(
  reviewId: string,
  decision: string,
  comment: string
): Promise<PortalActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_portal_review", {
    p_review_id: reviewId,
    p_decision: decision,
    p_comment: comment,
  });

  if (error) {
    return {
      ok: false,
      error: "Could not save your decision. Please try again.",
    };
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
      (payload?.error && REVIEW_ERRORS[payload.error]) ??
      "Could not save your decision. Please try again.",
  };
}
