import Link from "next/link";
import { FileText, Search } from "lucide-react";
import { loadWorkspaceDocs } from "@/lib/control/workspace-docs";
import { flattenWorkspaceDocTree } from "@/lib/control/workspace-doc-tree";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { archiveWorkspaceDoc, createWorkspaceDoc } from "./actions";
import DocsFilesNotReadyNotice from "./not-ready";
import ui from "../ui/ui.module.css";
import styles from "./docs-files.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "title-required": "Give the doc a title first.",
  "invalid-parent": "That parent doc is no longer available.",
  "invalid-link": "That project or company is not in this workspace.",
  save: "That doc could not be saved. Please try again.",
  "missing-id": "That doc could not be found.",
};

export default async function WorkspaceDocsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const data = await loadWorkspaceDocs(supabase, context.workspace.id);

  const projectName = new Map(data.projects.map((item) => [item.id, item.name]));
  const companyName = new Map(data.companies.map((item) => [item.id, item.name]));
  const allRows = flattenWorkspaceDocTree(data.docs);
  const query = q.toLocaleLowerCase();
  const rows = query
    ? allRows.filter((row) => row.doc.title.toLocaleLowerCase().includes(query))
    : allRows;
  const archivedCount = data.allDocs.length - data.docs.length;

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <FileText size={19} strokeWidth={1.8} />
          </span>
          <div>
            <h1 className={ui.pageHeadTitle}>Docs</h1>
            <p className={ui.pageHeadSub}>
              The workspace wiki — SOPs, handbooks and notes for the whole
              team, nested like Notion pages.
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
              {ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES.save}
            </div>
          )}

          <p className={ui.summaryLine}>
            <strong>{data.docs.length}</strong>{" "}
            {data.docs.length === 1 ? "doc" : "docs"}
            {archivedCount > 0
              ? ` · ${archivedCount} archived (hidden)`
              : ""}
          </p>

          <form method="get" action="/control/docs-files" className={ui.toolbar}>
            <Search size={16} aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search docs by title…"
              aria-label="Search docs by title"
              className={`${ui.input} ${ui.grow}`}
            />
            <button type="submit" className={ui.btnQuiet}>
              Search
            </button>
            {q && (
              <Link href="/control/docs-files" className={ui.btnQuiet}>
                Clear
              </Link>
            )}
          </form>

          {rows.length === 0 ? (
            <div className={ui.emptyPlain}>
              <p className={ui.emptyPlainTitle}>
                {q ? `No docs match “${q}”.` : "No docs yet."}
              </p>
              <p className={ui.emptyPlainText}>
                {q
                  ? "Try a different title, or clear the search to browse the full tree."
                  : "Write the first page below — a process, a handbook, a set of notes the whole workspace should share."}
              </p>
            </div>
          ) : (
            <div className={styles.treeSurface}>
              {rows.map(({ doc, depth, path }) => (
                <div
                  key={doc.id}
                  className={styles.treeRow}
                  style={{ paddingLeft: 14 + depth * 24 }}
                >
                  <span className={styles.treeIcon} aria-hidden>
                    {doc.icon ?? <FileText size={16} />}
                  </span>
                  <div className={ui.grow} style={{ minWidth: 0 }}>
                    <Link
                      href={`/control/docs-files/${doc.id}`}
                      className={styles.treeTitle}
                    >
                      {doc.title}
                    </Link>
                    <div className={styles.treeMeta}>
                      {q
                        ? `${path.map((item) => item.title).join(" / ")} · `
                        : ""}
                      updated {doc.updated_at.slice(0, 10)}
                      {doc.project_id
                        ? ` · ${projectName.get(doc.project_id) ?? "Linked project"}`
                        : ""}
                      {doc.company_id
                        ? ` · ${companyName.get(doc.company_id) ?? "Linked company"}`
                        : ""}
                    </div>
                  </div>
                  <form action={archiveWorkspaceDoc}>
                    <input type="hidden" name="doc_id" value={doc.id} />
                    <button type="submit" className={ui.btnQuiet}>
                      Archive
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}

          <p className={ui.panelHint}>
            Archiving a doc hides it; its child docs move up to the top level
            rather than being archived with it.
          </p>

          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>New doc</h2>
            <form action={createWorkspaceDoc} className={ui.form}>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Title *</span>
                  <input
                    className={ui.input}
                    name="title"
                    required
                    placeholder="e.g. Client onboarding handbook"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Icon</span>
                  <input
                    className={ui.input}
                    name="icon"
                    maxLength={8}
                    placeholder="Optional emoji"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Parent doc</span>
                  <select className={ui.select} name="parent_id" defaultValue="">
                    <option value="">Top level</option>
                    {allRows.map(({ doc, path }) => (
                      <option key={doc.id} value={doc.id}>
                        {path.map((item) => item.title).join(" / ")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Linked project</span>
                  <select className={ui.select} name="project_id" defaultValue="">
                    <option value="">No project</option>
                    {data.projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Linked company</span>
                  <select className={ui.select} name="company_id" defaultValue="">
                    <option value="">No company</option>
                    {data.companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Create doc
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
