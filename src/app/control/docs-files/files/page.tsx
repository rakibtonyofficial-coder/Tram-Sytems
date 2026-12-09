import Link from "next/link";
import { Download, File, FolderOpen, Search } from "lucide-react";
import {
  WORKSPACE_FILES_BUCKET,
  formatFileSize,
  loadWorkspaceFiles,
} from "@/lib/control/workspace-docs";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { deleteWorkspaceFile, uploadWorkspaceFile } from "../actions";
import DocsFilesNotReadyNotice from "../not-ready";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-file": "Choose a file to upload first.",
  "file-too-large": "That file is over the 10 MB limit.",
  "upload-failed": "That file could not be uploaded. Please try again.",
  "file-not-found": "That file could not be found.",
  "file-delete-failed": "That file could not be deleted. Please try again.",
  "not-allowed": "Only owners, admins and managers can delete library files.",
  "missing-id": "That file could not be found.",
};

export default async function WorkspaceFilesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const data = await loadWorkspaceFiles(supabase, context.workspace.id, q);
  const canDelete = ["owner", "admin", "manager"].includes(context.role);

  // Short-lived signed download URLs (60 seconds), the same
  // pattern project files use — the bucket itself stays private.
  const downloadUrls = new Map<string, string | null>();
  if (data.available) {
    await Promise.all(
      data.files.map(async (file) => {
        const { data: signed } = await supabase.storage
          .from(WORKSPACE_FILES_BUCKET)
          .createSignedUrl(file.storage_path, 60);
        downloadUrls.set(file.id, signed?.signedUrl ?? null);
      }),
    );
  }

  const totalBytes = data.files.reduce((sum, file) => sum + file.size_bytes, 0);

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <FolderOpen size={19} strokeWidth={1.8} />
          </span>
          <div>
            <h1 className={ui.pageHeadTitle}>Files</h1>
            <p className={ui.pageHeadSub}>
              The workspace library — shared files that do not belong to one
              project. Stored privately; downloads use short-lived links.
            </p>
          </div>
        </div>
      </header>

      {!data.available ? (
        <DocsFilesNotReadyNotice />
      ) : (
        <>
          {params.error && (
            <div className={ui.error}>
              {ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["upload-failed"]}
            </div>
          )}

          <p className={ui.summaryLine}>
            <strong>{data.files.length}</strong>{" "}
            {data.files.length === 1 ? "file" : "files"}
            {data.files.length > 0 ? ` · ${formatFileSize(totalBytes)} shown` : ""}
            {q ? ` · matching “${q}”` : ""}
          </p>

          <form
            method="get"
            action="/control/docs-files/files"
            className={ui.toolbar}
          >
            <Search size={16} aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search files by name…"
              aria-label="Search files by name"
              className={`${ui.input} ${ui.grow}`}
            />
            <button type="submit" className={ui.btnQuiet}>
              Search
            </button>
            {q && (
              <Link href="/control/docs-files/files" className={ui.btnQuiet}>
                Clear
              </Link>
            )}
          </form>

          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>Upload a file</h2>
            <form action={uploadWorkspaceFile} className={ui.form}>
              <label className={ui.field}>
                <span className={ui.label}>File (up to 10 MB)</span>
                <input className={ui.input} type="file" name="file" required />
              </label>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Upload to library
                </button>
              </div>
            </form>
          </section>

          {data.files.length === 0 ? (
            <div className={ui.emptyPlain}>
              <p className={ui.emptyPlainTitle}>
                {q ? `No files match “${q}”.` : "No files in the library yet."}
              </p>
              <p className={ui.emptyPlainText}>
                {q
                  ? "Try a different name, or clear the search to see every file."
                  : "Upload the first shared file above — brand assets, contracts, templates, anything the whole workspace needs."}
              </p>
            </div>
          ) : (
            <div className={ui.dbWrap}>
              <table className={ui.dbTable}>
                <thead>
                  <tr>
                    <th>
                      <span className={ui.dbTh}>
                        <File size={13} aria-hidden /> Name
                      </span>
                    </th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>Uploaded by</th>
                    <th>Date</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {data.files.map((file) => {
                    const downloadUrl = downloadUrls.get(file.id);
                    return (
                      <tr key={file.id}>
                        <td>
                          {downloadUrl ? (
                            <a href={downloadUrl} target="_blank" rel="noreferrer">
                              {file.name}
                            </a>
                          ) : (
                            file.name
                          )}
                        </td>
                        <td className={ui.cellMuted}>{file.mime_type ?? "—"}</td>
                        <td>{formatFileSize(file.size_bytes)}</td>
                        <td>
                          {data.memberNames.get(file.uploaded_by) ??
                            "Team member"}
                        </td>
                        <td>{file.created_at.slice(0, 10)}</td>
                        <td>
                          <div className={ui.linkRow}>
                            {downloadUrl && (
                              <a
                                href={downloadUrl}
                                target="_blank"
                                rel="noreferrer"
                                className={ui.btnQuiet}
                              >
                                <Download size={13} aria-hidden /> Download
                              </a>
                            )}
                            {canDelete && (
                              <form action={deleteWorkspaceFile}>
                                <input
                                  type="hidden"
                                  name="file_id"
                                  value={file.id}
                                />
                                <button
                                  type="submit"
                                  className={ui.btnQuietDanger}
                                >
                                  Delete
                                </button>
                              </form>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
