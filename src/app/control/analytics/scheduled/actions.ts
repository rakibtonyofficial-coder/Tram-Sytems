"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

const SCHEDULED_PATH = "/control/analytics/scheduled";
const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Parse a comma-separated recipient list; null when any entry
 *  is not a plausible email address. */
function parseRecipients(raw: string | null): string[] | null {
  if (!raw) return [];
  const entries = raw
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const entry of entries) {
    if (!EMAIL_PATTERN.test(entry)) return null;
    const key = entry.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      recipients.push(entry);
    }
  }
  return recipients;
}

export async function createSchedule(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const reportId = text(formData, "report_id");
  if (!reportId) {
    redirect(`${SCHEDULED_PATH}?error=missing-report`);
  }

  // The report must belong to this workspace.
  const { data: report } = await supabase
    .from("saved_reports")
    .select("id")
    .eq("id", reportId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!report) {
    redirect(`${SCHEDULED_PATH}?error=missing-report`);
  }

  const recipients = parseRecipients(text(formData, "recipients"));
  if (recipients === null) {
    redirect(`${SCHEDULED_PATH}?error=invalid-recipients`);
  }
  if (recipients.length === 0) {
    redirect(`${SCHEDULED_PATH}?error=no-recipients`);
  }

  const frequencyRaw = text(formData, "frequency") ?? "weekly";
  const frequency = (FREQUENCIES as readonly string[]).includes(frequencyRaw)
    ? frequencyRaw
    : "weekly";
  const enabled = formData.get("enabled") === "on";

  const { error } = await supabase.from("report_schedules").insert({
    workspace_id: workspaceId,
    report_id: reportId,
    recipients,
    frequency,
    enabled,
  });

  if (error) {
    redirect(`${SCHEDULED_PATH}?error=create-failed`);
  }

  revalidatePath(SCHEDULED_PATH);
  redirect(`${SCHEDULED_PATH}?created=1`);
}

export async function toggleSchedule(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(SCHEDULED_PATH);
  }

  const { data } = await supabase
    .from("report_schedules")
    .select("enabled")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) {
    redirect(`${SCHEDULED_PATH}?error=not-found`);
  }

  const { error } = await supabase
    .from("report_schedules")
    .update({ enabled: !data.enabled })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${SCHEDULED_PATH}?error=toggle-failed`);
  }

  revalidatePath(SCHEDULED_PATH);
  redirect(SCHEDULED_PATH);
}

export async function deleteSchedule(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(SCHEDULED_PATH);
  }

  const { error } = await supabase
    .from("report_schedules")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${SCHEDULED_PATH}?error=delete-failed`);
  }

  revalidatePath(SCHEDULED_PATH);
  redirect(SCHEDULED_PATH);
}
