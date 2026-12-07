"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isReportSource } from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  defaultDefinition,
  reportBuilderPath as builderPath,
  reportsListPath as listPath,
  toReportRow,
  type SavedReportRow,
} from "./lib";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function loadReport(
  supabase: SupabaseServerClient,
  workspaceId: string,
  id: string,
): Promise<SavedReportRow | null> {
  const { data } = await supabase
    .from("saved_reports")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;
  return toReportRow(data as Record<string, unknown>);
}

export async function createReport(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect(`${listPath()}?error=missing-name`);
  }

  const source = text(formData, "source") ?? "";
  if (!isReportSource(source)) {
    redirect(`${listPath()}?error=bad-source`);
  }

  const { data, error } = await supabase
    .from("saved_reports")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: null,
      source,
      definition: defaultDefinition(source),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=create-failed`);
  }

  revalidatePath(listPath());
  redirect(builderPath(data.id as string));
}

export async function duplicateReport(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const report = await loadReport(supabase, workspaceId, id);
  if (!report) {
    redirect(`${listPath()}?error=not-found`);
  }

  const { data, error } = await supabase
    .from("saved_reports")
    .insert({
      workspace_id: workspaceId,
      name: `${report.name} copy`,
      description: report.description || null,
      source: report.source,
      definition: report.definition,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${listPath()}?error=duplicate-failed`);
  }

  revalidatePath(listPath());
  redirect(builderPath(data.id as string));
}

export async function deleteReport(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  // Schedules for this report are removed by the FK cascade.
  const { error } = await supabase
    .from("saved_reports")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${listPath()}?error=delete-failed`);
  }

  revalidatePath(listPath());
  redirect(listPath());
}
