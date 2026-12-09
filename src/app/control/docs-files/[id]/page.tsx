import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, FileText } from "lucide-react";
import { loadWorkspaceDocs } from "@/lib/control/workspace-docs";
import {
  flattenWorkspaceDocTree,
  workspaceDocPath,
} from "@/lib/control/workspace-doc-tree";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceDoc } from "@/types/control/workspace-docs";
import { archiveWorkspaceDoc } from "../actions";
import WorkspaceDocEditor from "../doc-editor";
import DocsFilesNotReadyNotice from "../not-ready";
import ui from "../../ui/ui.module.css";
import styles from "../docs-files.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

export default async function WorkspaceDocPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: docData, error: docError } = await supabase
    .from("workspace_docs")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (docError) {
    return (
      <main className={ui.page}>
        <header className={ui.pageHead}>
          <div className={ui.pageHeadMain}>
            <span className={ui.pageHeadIcon}>
              <FileText size={19} strokeWidth={1.8} />
            </span>
            <h1 className={ui.pageHeadTitle}>Doc</h1>
          </div>
        </header>
        <DocsFilesNotReadyNotice />
      </main>
    );
  }
  if (!docData) notFound();

  const doc = docData as WorkspaceDoc;
  const data = await loadWorkspaceDocs(supabase, workspaceId);
  const allById = new Map(data.allDocs.map((item) => [item.id, item]));
  const path = workspaceDocPath(doc, allById);
  const ancestors = path.slice(0, -1);

  // A doc can never be parented to itself or a descendant —
  // those options are not offered (the action also enforces it).
  const descendantIds = new Set(
    flattenWorkspaceDocTree(data.docs)
      .filter((row) => row.path.some((item) => item.id === doc.id) && row.doc.id !== doc.id)
      .map((row) => row.doc.id),
  );
  const parentOptions = flattenWorkspaceDocTree(data.docs)
    .filter((row) => row.doc.id !== doc.id && !descendantIds.has(row.doc.id))
    .map((row) => ({
      id: row.doc.id,
      label: row.path.map((item) => item.title).join(" / "),
    }));

  return (
    <main className={ui.page}>
      <div className={ui.docWrap}>
        <nav className={styles.breadcrumb} aria-label="Doc breadcrumb">
          <Link href="/control/docs-files">Docs</Link>
          {ancestors.map((ancestor) => (
            <span key={ancestor.id} className={ui.linkRow} style={{ gap: 6 }}>
              <ChevronRight size={13} aria-hidden />
              <Link href={`/control/docs-files/${ancestor.id}`}>
                {ancestor.title}
              </Link>
            </span>
          ))}
          <ChevronRight size={13} aria-hidden />
          <span className={styles.breadcrumbCurrent}>{doc.title}</span>
        </nav>

        {query.error && (
          <div className={ui.error}>
            That change could not be saved. Please try again.
          </div>
        )}
        {doc.archived_at && (
          <div className={ui.notice}>
            This doc is archived. It no longer appears in the Docs list, but
            its content is kept here.
          </div>
        )}

        <WorkspaceDocEditor
          doc={doc}
          parentOptions={parentOptions}
          projects={data.projects}
          companies={data.companies}
          authorLabel={data.memberNames.get(doc.created_by) ?? "Team member"}
        />

        {!doc.archived_at && (
          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>Archive</h2>
            <p className={ui.panelHint}>
              Archiving hides this doc from the list. Child docs move up to
              the top level; nothing is deleted.
            </p>
            <form action={archiveWorkspaceDoc}>
              <input type="hidden" name="doc_id" value={doc.id} />
              <button type="submit" className={ui.btnQuietDanger}>
                Archive this doc
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
