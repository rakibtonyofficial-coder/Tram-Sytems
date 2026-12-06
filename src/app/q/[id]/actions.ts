"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Records the client's answer through the respond_to_proposal RPC —
 * the only write path on the public surface. The RPC itself refuses
 * anything that is not currently 'sent' or 'viewed'.
 */
export async function respondToProposal(formData: FormData) {
  const id = formData.get("id");
  const response = formData.get("response");
  if (typeof id !== "string" || !id) {
    redirect("/");
  }
  const accept = response === "accept";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_to_proposal", {
    p_id: id,
    p_accept: accept,
  });

  const result = data as { ok?: boolean } | null;
  if (error || !result?.ok) {
    redirect(`/q/${id}?error=respond-failed`);
  }

  redirect(`/q/${id}?responded=${accept ? "accepted" : "rejected"}`);
}
