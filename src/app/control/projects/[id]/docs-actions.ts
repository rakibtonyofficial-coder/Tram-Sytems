"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function docsPath(projectId: string, docId?: string): string {
  const base = `/control/projects/${projectId}?tab=docs`;
  return docId ? `${base}&doc=${docId}` : base;
}

/** Verifies the project belongs to the caller's workspace. */
async function requireProject(projectId: string | null): Promise<string> {
  const context = await getWorkspaceContext();
  if (!projectId) {
    redirect("/control/projects?error=missing-id");
  }
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();
  if (!data) {
    redirect("/control/projects?error=not-found");
  }
  return context.workspace.id;
}

export async function createDoc(formData: FormData) {
  const projectId = text(formData, "project_id");
  const workspaceId = await requireProject(projectId);
  const supabase = await createClient();
  const context = await getWorkspaceContext();

  const title = text(formData, "title");
  if (!title || !projectId) {
    redirect(docsPath(projectId ?? ""));
  }

  // New docs land at the end of the list.
  const { data: lastRows } = await supabase
    .from("project_docs")
    .select("position")
    .eq("workspace_id", workspaceId)
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1);
  const position = ((lastRows?.[0]?.position as number | undefined) ?? -1) + 1;

  const { data, error } = await supabase
    .from("project_docs")
    .insert({
      workspace_id: workspaceId,
      project_id: projectId,
      title,
      content: "",
      position,
      created_by: context.userId,
      updated_by: context.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`/control/projects/${projectId}?error=save`);
  }

  revalidatePath(`/control/projects/${projectId}`);
  redirect(docsPath(projectId, data.id as string));
}

export async function updateDoc(formData: FormData) {
  const projectId = text(formData, "project_id");
  const workspaceId = await requireProject(projectId);
  const supabase = await createClient();
  const context = await getWorkspaceContext();

  const docId = text(formData, "doc_id");
  const title = text(formData, "title");
  if (!docId || !title || !projectId) {
    redirect(docsPath(projectId ?? ""));
  }

  const contentRaw = formData.get("content");
  const content = typeof contentRaw === "string" ? contentRaw : "";

  const { error } = await supabase
    .from("project_docs")
    .update({ title, content, updated_by: context.userId })
    .eq("id", docId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`/control/projects/${projectId}?error=save`);
  }

  revalidatePath(`/control/projects/${projectId}`);
  redirect(docsPath(projectId, docId));
}

export type DocInlineResult = { ok: true } | { ok: false; error: string };

/**
 * Autosave variant of updateDoc for the in-place doc editor: same
 * workspace + project guards, but returns {ok} instead of redirecting
 * so the editor can save debounced without a page round trip.
 */
export async function updateDocInline(
  projectId: string,
  docId: string,
  patch: { title?: string; content?: string }
): Promise<DocInlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!project) {
    return { ok: false, error: "Project not found in this workspace." };
  }

  const payload: Record<string, unknown> = {
    updated_by: context.userId,
  };
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (!title) return { ok: false, error: "Title cannot be empty." };
    payload.title = title;
  }
  if (patch.content !== undefined) {
    payload.content = patch.content;
  }
  if (Object.keys(payload).length === 1) {
    return { ok: false, error: "Nothing to save." };
  }

  const { error } = await supabase
    .from("project_docs")
    .update(payload)
    .eq("id", docId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId);

  if (error) {
    return { ok: false, error: "Could not save. Please try again." };
  }
  return { ok: true };
}

export async function deleteDoc(formData: FormData) {
  const projectId = text(formData, "project_id");
  const workspaceId = await requireProject(projectId);
  const supabase = await createClient();

  const docId = text(formData, "doc_id");
  if (!docId || !projectId) {
    redirect(docsPath(projectId ?? ""));
  }

  const { error } = await supabase
    .from("project_docs")
    .delete()
    .eq("id", docId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId);

  if (error) {
    redirect(`/control/projects/${projectId}?error=save`);
  }

  revalidatePath(`/control/projects/${projectId}`);
  redirect(docsPath(projectId));
}
