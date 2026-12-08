"use server";

import { createClient } from "@/lib/supabase/server";
import type { PublicFormData } from "@/types/control/forms";

export type PublicSubmitResult = {
  ok: boolean;
  success_message: string | null;
  redirect_url: string | null;
  error: string | null;
};

export async function submitPublicForm(
  formId: string,
  data: PublicFormData
): Promise<PublicSubmitResult> {
  const supabase = await createClient();

  const { data: result, error } = await supabase.rpc("submit_public_form", {
    p_form_id: formId,
    p_data: data,
  });

  if (error || !result || typeof result !== "object") {
    return {
      ok: false,
      success_message: null,
      redirect_url: null,
      error: "Something went wrong. Please try again.",
    };
  }

  const payload = result as {
    ok?: boolean;
    success_message?: string | null;
    redirect_url?: string | null;
  };

  if (!payload.ok) {
    return {
      ok: false,
      success_message: null,
      redirect_url: null,
      error: "This form is not available right now.",
    };
  }

  return {
    ok: true,
    success_message: payload.success_message ?? null,
    redirect_url: payload.redirect_url ?? null,
    error: null,
  };
}

export type LeadSubmitResult = {
  ok: boolean;
  error: string | null;
};

const LEAD_ERROR_MESSAGES: Record<string, string> = {
  missing_name: "Please tell us your name.",
  missing_email: "Please add your email so we can reply.",
  invalid_email: "That email address does not look right. Please check it.",
  missing_date: "Please pick a preferred date.",
  page_not_available: "This form is not available right now.",
  invalid_data: "Something went wrong. Please try again.",
};

/**
 * Native lead_form block submission inside a funnel step.
 * The RPC resolves the workspace and the section's stored
 * settings server-side; the client only supplies answers.
 */
export async function submitFunnelLead(
  stepId: string,
  sectionId: string,
  data: Record<string, string>
): Promise<LeadSubmitResult> {
  const supabase = await createClient();

  const { data: result, error } = await supabase.rpc("submit_funnel_lead", {
    p_step_id: stepId,
    p_section_id: sectionId,
    p_data: data,
  });

  if (error || !result || typeof result !== "object") {
    return { ok: false, error: "Something went wrong. Please try again." };
  }

  const payload = result as { ok?: boolean; error?: string | null };
  if (!payload.ok) {
    return {
      ok: false,
      error:
        (payload.error && LEAD_ERROR_MESSAGES[payload.error]) ??
        "Something went wrong. Please try again.",
    };
  }

  return { ok: true, error: null };
}

/** Fire-and-forget view logging; never fails the page. */
export async function recordPageView(
  pageId: string | null,
  stepId: string | null
): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.rpc("record_page_view", {
      p_page_id: pageId,
      p_step_id: stepId,
    });
  } catch {
    // View counts are best-effort only.
  }
}
