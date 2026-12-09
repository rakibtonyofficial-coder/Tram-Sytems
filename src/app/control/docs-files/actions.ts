"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  MAX_WORKSPACE_FILE_BYTES,
  WORKSPACE_FILES_BUCKET,
  sanitizeStorageFilename,
} from "@/lib/control/workspace-docs";
import { workspaceDocWouldCycle } from "@/lib/control/workspace-doc-tree";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceDoc } from "@/types/control/workspace-docs";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function docsPath(error?: string): string {
  return error ? `/control/docs-files?error=${error}` : "/control/docs-files";
}

function docPath(docId: string, error?: string): string {
  return error
    ? `/control/docs-files/${docId}?error=${error}`
    : `/control/docs-files/${docId}`;
}

function filesPath(error?: string): string {
  return error
    ? `/control/docs-files/files?error=${error}`
    : "/control/docs-files/files";
}

async function validateOptionalLink(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: "projects" | "companies",
  workspaceId: string,
  id: string | null,
): Promise<boolean> {
  if (!id) return true;
  const { data } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function createWorkspaceDoc(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const title = text(formData, "title");
  if (!title) redirect(docsPath("title-required"));

  const parentId = text(formData, "parent_id");
  const projectId = text(formData, "project_id");
  const companyId = text(formData, "company_id");
  const icon = text(formData, "icon");

  if (parentId) {
    const { data: parent } = await supabase
      .from("workspace_docs")
      .select("id")
      .eq("id", parentId)
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .maybeSingle();
    if (!parent) redirect(docsPath("invalid-parent"));
  }
  if (
    !(await validateOptionalLink(supabase, "projects", workspaceId, projectId)) ||
    !(await validateOptionalLink(supabase, "companies", workspaceId, companyId))
  ) {
    redirect(docsPath("invalid-link"));
  }

  const { data, error } = await supabase
    .from("workspace_docs")
    .insert({
      workspace_id: workspaceId,
      parent_id: parentId,
      title,
      icon: icon ? icon.slice(0, 8) : null,
      content: "",
      project_id: projectId,
      company_id: companyId,
      created_by: context.userId,
    })
    .select("id")
    .single();

  if (error || !data) redirect(docsPath("save"));
  revalidatePath("/control/docs-files");
  redirect(docPath(data.id as string));
}

export type WorkspaceDocInlineResult =
  | { ok: true }
  | { ok: false; error: string };

export async function updateWorkspaceDocInline(
  docId: string,
  patch: {
    title?: string;
    content?: string;
    icon?: string | null;
    parentId?: string | null;
    projectId?: string | null;
    companyId?: string | null;
  },
): Promise<WorkspaceDocInlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: existing, error: existingError } = await supabase
    .from("workspace_docs")
    .select("*")
    .eq("id", docId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (existingError) {
    return {
      ok: false,
      error: "Workspace Docs are not live yet. Run the migration first.",
    };
  }
  if (!existing) return { ok: false, error: "Doc not found in this workspace." };

  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const title = patch.title.trim();
    if (!title) return { ok: false, error: "Title cannot be empty." };
    payload.title = title;
  }
  if (patch.content !== undefined) payload.content = patch.content;
  if (patch.icon !== undefined) {
    const icon = patch.icon?.trim();
    payload.icon = icon ? icon.slice(0, 8) : null;
  }
  if (patch.projectId !== undefined) {
    if (
      !(await validateOptionalLink(
        supabase,
        "projects",
        workspaceId,
        patch.projectId,
      ))
    ) {
      return { ok: false, error: "That project is not in this workspace." };
    }
    payload.project_id = patch.projectId;
  }
  if (patch.companyId !== undefined) {
    if (
      !(await validateOptionalLink(
        supabase,
        "companies",
        workspaceId,
        patch.companyId,
      ))
    ) {
      return { ok: false, error: "That company is not in this workspace." };
    }
    payload.company_id = patch.companyId;
  }
  if (patch.parentId !== undefined) {
    if (patch.parentId) {
      const { data: allRows, error: allError } = await supabase
        .from("workspace_docs")
        .select("*")
        .eq("workspace_id", workspaceId);
      if (allError) return { ok: false, error: "Could not validate the parent doc." };
      const allDocs = (allRows ?? []) as WorkspaceDoc[];
      const parent = allDocs.find((doc) => doc.id === patch.parentId);
      if (!parent || parent.archived_at) {
        return { ok: false, error: "That parent doc is not available." };
      }
      if (workspaceDocWouldCycle(allDocs, docId, patch.parentId)) {
        return {
          ok: false,
          error: "A doc cannot sit inside itself or one of its children.",
        };
      }
    }
    payload.parent_id = patch.parentId;
  }

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: "Nothing to save." };
  }

  const { error } = await supabase
    .from("workspace_docs")
    .update(payload)
    .eq("id", docId)
    .eq("workspace_id", workspaceId);
  if (error) return { ok: false, error: "Could not save. Please try again." };

  revalidatePath("/control/docs-files");
  revalidatePath(docPath(docId));
  return { ok: true };
}

export async function archiveWorkspaceDoc(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const docId = text(formData, "doc_id");
  if (!docId) redirect(docsPath("missing-id"));

  const { error } = await supabase
    .from("workspace_docs")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", docId)
    .eq("workspace_id", context.workspace.id)
    .is("archived_at", null);

  if (error) redirect(docPath(docId, "save"));
  revalidatePath("/control/docs-files");
  redirect(docsPath());
}

export async function uploadWorkspaceFile(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    redirect(filesPath("missing-file"));
  }
  if (file.size > MAX_WORKSPACE_FILE_BYTES) {
    redirect(filesPath("file-too-large"));
  }

  const displayName = file.name.split(/[\\/]/).pop()?.trim() || "Untitled file";
  const storagePath = `${workspaceId}/library/${Date.now()}-${sanitizeStorageFilename(file.name)}`;

  const { error: uploadError } = await supabase.storage
    .from(WORKSPACE_FILES_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });
  if (uploadError) redirect(filesPath("upload-failed"));

  const { error: insertError } = await supabase.from("workspace_files").insert({
    workspace_id: workspaceId,
    name: displayName,
    storage_path: storagePath,
    size_bytes: file.size,
    mime_type: file.type || null,
    uploaded_by: context.userId,
  });

  if (insertError) {
    // Do not leave an orphaned object behind when the row fails.
    await supabase.storage.from(WORKSPACE_FILES_BUCKET).remove([storagePath]);
    redirect(filesPath("upload-failed"));
  }

  revalidatePath("/control/docs-files/files");
  redirect(filesPath());
}

export async function deleteWorkspaceFile(formData: FormData) {
  const context = await getWorkspaceContext();
  if (!["owner", "admin", "manager"].includes(context.role)) {
    redirect(filesPath("not-allowed"));
  }

  const supabase = await createClient();
  const fileId = text(formData, "file_id");
  if (!fileId) redirect(filesPath("missing-id"));

  const { data: row } = await supabase
    .from("workspace_files")
    .select("storage_path")
    .eq("id", fileId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();
  if (!row) redirect(filesPath("file-not-found"));

  // Remove the object first so a failed row delete cannot leave
  // a downloadable library file without a record.
  await supabase.storage
    .from(WORKSPACE_FILES_BUCKET)
    .remove([row.storage_path as string]);

  const { error } = await supabase
    .from("workspace_files")
    .delete()
    .eq("id", fileId)
    .eq("workspace_id", context.workspace.id);
  if (error) redirect(filesPath("file-delete-failed"));

  revalidatePath("/control/docs-files/files");
  redirect(filesPath());
}
