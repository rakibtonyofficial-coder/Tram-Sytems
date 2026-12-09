import { createClient } from "@/lib/supabase/server";
import type {
  WorkspaceDoc,
  WorkspaceDocOption,
  WorkspaceFile,
} from "@/types/control/workspace-docs";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const WORKSPACE_FILES_BUCKET = "project-files";
export const MAX_WORKSPACE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export type WorkspaceDocsData = {
  available: boolean;
  docs: WorkspaceDoc[];
  allDocs: WorkspaceDoc[];
  projects: WorkspaceDocOption[];
  companies: WorkspaceDocOption[];
  memberNames: Map<string, string>;
};

export type WorkspaceFilesData = {
  available: boolean;
  files: WorkspaceFile[];
  memberNames: Map<string, string>;
};

export async function loadMemberNames(
  supabase: SupabaseServerClient,
  workspaceId: string,
): Promise<Map<string, string>> {
  const { data: memberRows } = await supabase
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const userIds = (memberRows ?? []).map((row) => row.user_id as string);
  if (userIds.length === 0) return new Map();

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", userIds);

  const names = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    names.set(
      profile.id as string,
      (profile.full_name as string | null)?.trim() || "Team member",
    );
  }
  for (const userId of userIds) {
    if (!names.has(userId)) names.set(userId, "Team member");
  }
  return names;
}

/**
 * Workspace Docs loader with the section's fail-soft contract:
 * until the 20261210120000 migration runs, the workspace_docs
 * probe errors and `available` is false — callers render the
 * migration notice instead of an empty wiki.
 */
export async function loadWorkspaceDocs(
  supabase: SupabaseServerClient,
  workspaceId: string,
): Promise<WorkspaceDocsData> {
  const { data, error } = await supabase
    .from("workspace_docs")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true });

  if (error) {
    return {
      available: false,
      docs: [],
      allDocs: [],
      projects: [],
      companies: [],
      memberNames: new Map(),
    };
  }

  const allDocs = (data ?? []) as WorkspaceDoc[];
  const [{ data: projectRows }, { data: companyRows }, memberNames] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true }),
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true }),
      loadMemberNames(supabase, workspaceId),
    ]);

  return {
    available: true,
    docs: allDocs.filter((doc) => !doc.archived_at),
    allDocs,
    projects: (projectRows ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
    })),
    companies: (companyRows ?? []).map((row) => ({
      id: row.id as string,
      name: row.name as string,
    })),
    memberNames,
  };
}

export async function loadWorkspaceFiles(
  supabase: SupabaseServerClient,
  workspaceId: string,
  query = "",
): Promise<WorkspaceFilesData> {
  let request = supabase
    .from("workspace_files")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);

  const cleanedQuery = query.replace(/[%_\\]/g, "").trim();
  if (cleanedQuery) {
    request = request.ilike("name", `%${cleanedQuery}%`);
  }

  const { data, error } = await request;
  if (error) {
    return { available: false, files: [], memberNames: new Map() };
  }

  return {
    available: true,
    files: (data ?? []) as WorkspaceFile[],
    memberNames: await loadMemberNames(supabase, workspaceId),
  };
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Strip path components and unsafe characters from an upload name. */
export function sanitizeStorageFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^\.+/, "")
    .replace(/^-+/, "");
  return cleaned.length > 0 ? cleaned : "file";
}
