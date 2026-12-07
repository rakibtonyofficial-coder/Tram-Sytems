"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  normalizeDefinition,
  validateDefinition,
} from "@/lib/control/reports-engine";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  reportBuilderPath as builderPath,
  reportViewPath as viewPath,
  reportsListPath as listPath,
  toReportRow,
} from "../lib";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseJsonField(formData: FormData, key: string): unknown {
  const raw = text(formData, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveReport(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const id = text(formData, "id");
  if (!id) {
    redirect(listPath());
  }

  const { data } = await supabase
    .from("saved_reports")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const current = data ? toReportRow(data as Record<string, unknown>) : null;
  if (!current) {
    redirect(`${listPath()}?error=not-found`);
  }

  const name = text(formData, "name");
  if (!name) {
    redirect(`${builderPath(id)}?error=missing-name`);
  }

  const description = text(formData, "description");
  const definition = normalizeDefinition(
    parseJsonField(formData, "definition"),
  );

  // The source is fixed after creation, so validation always runs
  // against the stored source — the form cannot change it.
  const issues = validateDefinition(current.source, definition);
  if (issues.length > 0) {
    const params = new URLSearchParams({
      error: "validation",
      issues: issues.join("\n"),
    });
    redirect(`${builderPath(id)}?${params.toString()}`);
  }

  const { error } = await supabase
    .from("saved_reports")
    .update({ name, description, definition })
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`${builderPath(id)}?error=save-failed`);
  }

  revalidatePath(listPath());
  revalidatePath(builderPath(id));
  revalidatePath(viewPath(id));
  redirect(`${viewPath(id)}?saved=1`);
}
