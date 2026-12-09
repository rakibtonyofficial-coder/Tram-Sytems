import ui from "../ui/ui.module.css";

/**
 * Shown on every Docs & Files surface until the workspace
 * docs/files migration has run — the tables honestly do not
 * exist before then, so the pages say so instead of rendering
 * empty shells.
 */
export default function DocsFilesNotReadyNotice() {
  return (
    <div className={ui.notice}>
      Workspace Docs &amp; Files are not switched on yet. Run the Workspace
      Docs &amp; Files migration
      (supabase/migrations/20261210120000_workspace_docs_files.sql) in the
      Supabase SQL Editor, then reload this page. Until then, project docs and
      project files work exactly as before.
    </div>
  );
}
