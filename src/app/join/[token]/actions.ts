"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvite(formData: FormData) {
  const token = formData.get("token");
  if (typeof token !== "string" || token.length === 0) {
    redirect("/control/login");
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("accept_workspace_invite", {
    p_token: token,
  });

  const payload =
    !error && data && typeof data === "object"
      ? (data as { ok?: boolean; error?: string })
      : null;

  if (payload?.ok) {
    redirect("/control/dashboard");
  }

  const code = payload?.error ?? "not_found";
  redirect(`/join/${token}?error=${encodeURIComponent(code)}`);
}
