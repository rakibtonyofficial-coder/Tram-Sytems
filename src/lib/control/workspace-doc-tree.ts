import type { WorkspaceDoc } from "@/types/control/workspace-docs";

export type WorkspaceDocTreeRow = {
  doc: WorkspaceDoc;
  depth: number;
  path: WorkspaceDoc[];
  hasChildren: boolean;
};

function compareDocs(a: WorkspaceDoc, b: WorkspaceDoc): number {
  const byTitle = a.title.localeCompare(b.title, undefined, {
    sensitivity: "base",
  });
  if (byTitle !== 0) return byTitle;
  return a.created_at.localeCompare(b.created_at);
}

export function workspaceDocPath(
  doc: WorkspaceDoc,
  docsById: ReadonlyMap<string, WorkspaceDoc>,
): WorkspaceDoc[] {
  const path: WorkspaceDoc[] = [];
  const seen = new Set<string>();
  let current: WorkspaceDoc | undefined = doc;

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parent_id ? docsById.get(current.parent_id) : undefined;
  }

  return path;
}

/**
 * Flatten a workspace doc collection into display order:
 * parents before children, siblings alphabetically, with each
 * row's depth and full ancestor path. Orphaned docs (parent
 * archived or missing) surface as roots, and parent cycles —
 * which the editor prevents but old data could contain — are
 * broken by promoting unvisited docs to roots so every doc is
 * returned exactly once.
 */
export function flattenWorkspaceDocTree(
  docs: readonly WorkspaceDoc[],
): WorkspaceDocTreeRow[] {
  const docsById = new Map(docs.map((doc) => [doc.id, doc]));
  const childrenByParent = new Map<string, WorkspaceDoc[]>();

  for (const doc of docs) {
    if (!doc.parent_id || doc.parent_id === doc.id || !docsById.has(doc.parent_id)) {
      continue;
    }
    const siblings = childrenByParent.get(doc.parent_id) ?? [];
    siblings.push(doc);
    childrenByParent.set(doc.parent_id, siblings);
  }
  for (const siblings of childrenByParent.values()) siblings.sort(compareDocs);

  const roots = docs
    .filter(
      (doc) =>
        !doc.parent_id || doc.parent_id === doc.id || !docsById.has(doc.parent_id),
    )
    .sort(compareDocs);

  const rows: WorkspaceDocTreeRow[] = [];
  const visited = new Set<string>();

  const visit = (doc: WorkspaceDoc, depth: number) => {
    if (visited.has(doc.id)) return;
    visited.add(doc.id);
    const children = childrenByParent.get(doc.id) ?? [];
    rows.push({
      doc,
      depth,
      path: workspaceDocPath(doc, docsById),
      hasChildren: children.length > 0,
    });
    for (const child of children) visit(child, depth + 1);
  };

  for (const root of roots) visit(root, 0);

  // Cycle members have no root; promote them in title order so
  // nothing silently disappears from the list.
  const unvisited = docs.filter((doc) => !visited.has(doc.id)).sort(compareDocs);
  for (const doc of unvisited) visit(doc, 0);

  return rows;
}

/** True when giving `docId` the parent `newParentId` would loop the tree. */
export function workspaceDocWouldCycle(
  docs: readonly WorkspaceDoc[],
  docId: string,
  newParentId: string | null,
): boolean {
  if (!newParentId) return false;
  if (newParentId === docId) return true;

  const docsById = new Map(docs.map((doc) => [doc.id, doc]));
  const seen = new Set<string>();
  let current = docsById.get(newParentId);

  while (current) {
    if (current.id === docId) return true;
    if (seen.has(current.id)) return true;
    seen.add(current.id);
    current = current.parent_id ? docsById.get(current.parent_id) : undefined;
  }

  return false;
}
