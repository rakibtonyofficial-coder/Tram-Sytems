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
