/**
 * Pure helpers for portal file uploads (no server imports, so
 * this module is unit-testable). The size cap mirrors the
 * internal project-file upload action and is enforced again
 * inside the register_portal_project_file RPC — these checks
 * exist so the client gets a fast, friendly error before any
 * bytes move.
 */

export const PORTAL_MAX_FILE_BYTES = 10 * 1024 * 1024; // ~10 MB

/**
 * Strip any path components and characters that are unsafe in
 * a storage key, keeping a readable base name + extension.
 * Same algorithm as the internal upload action.
 */
export function sanitizePortalFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^\.+/, "")
    .replace(/^-+/, "");
  return cleaned.length > 0 ? cleaned : "file";
}

/** Display name as the client typed it, minus any path parts. */
export function portalFileDisplayName(rawName: string): string {
  return rawName.split(/[\\/]/).pop()?.trim() || "Untitled file";
}

export type PortalFileSizeProblem = "empty" | "too_large" | null;

/** Null when the size is acceptable. */
export function portalFileSizeProblem(size: number): PortalFileSizeProblem {
  if (!Number.isFinite(size) || size <= 0) return "empty";
  if (size > PORTAL_MAX_FILE_BYTES) return "too_large";
  return null;
}

/** Storage object path for a portal upload (agency path shape). */
export function portalStoragePath(
  workspaceId: string,
  projectId: string,
  fileName: string,
  now: number = Date.now()
): string {
  return `${workspaceId}/${projectId}/${now}-${sanitizePortalFilename(fileName)}`;
}
