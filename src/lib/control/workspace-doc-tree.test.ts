import { describe, expect, it } from "vitest";
import {
  flattenWorkspaceDocTree,
  workspaceDocPath,
  workspaceDocWouldCycle,
} from "./workspace-doc-tree";
import type { WorkspaceDoc } from "@/types/control/workspace-docs";

function doc(
  id: string,
  title: string,
  parent_id: string | null = null,
  created_at = "2026-12-10T00:00:00.000Z",
): WorkspaceDoc {
  return {
    id,
    workspace_id: "workspace-1",
    parent_id,
    title,
    icon: null,
    content: "",
    project_id: null,
    company_id: null,
    created_by: "user-1",
    archived_at: null,
    created_at,
    updated_at: created_at,
  };
}

describe("flattenWorkspaceDocTree", () => {
  it("orders parents before alphabetised children and reports depth/path", () => {
    const guide = doc("guide", "Guide");
    const start = doc("start", "Start here", "guide");
    const advanced = doc("advanced", "Advanced", "guide");
    const child = doc("child", "Child", "start");

    const rows = flattenWorkspaceDocTree([child, advanced, guide, start]);

    expect(rows.map((row) => row.doc.id)).toEqual([
      "guide",
      "advanced",
      "start",
      "child",
    ]);
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 1, 2]);
    expect(rows[3].path.map((item) => item.id)).toEqual([
      "guide",
      "start",
      "child",
    ]);
    expect(rows[0].hasChildren).toBe(true);
    expect(rows[3].hasChildren).toBe(false);
  });

  it("promotes orphans to roots", () => {
    const orphan = doc("orphan", "Orphan", "archived-parent");
    const rows = flattenWorkspaceDocTree([orphan]);
    expect(rows).toHaveLength(1);
    expect(rows[0].depth).toBe(0);
  });

  it("returns every member of a parent cycle exactly once", () => {
    const a = doc("a", "A", "b");
    const b = doc("b", "B", "a");
    const rows = flattenWorkspaceDocTree([a, b]);
    expect(rows.map((row) => row.doc.id).sort()).toEqual(["a", "b"]);
  });
});

describe("workspaceDocPath", () => {
  it("stops safely when the parent chain contains a cycle", () => {
    const a = doc("a", "A", "b");
    const b = doc("b", "B", "a");
    const byId = new Map([
      [a.id, a],
      [b.id, b],
    ]);
    expect(workspaceDocPath(a, byId).map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("workspaceDocWouldCycle", () => {
  it("rejects self-parenting and choosing a descendant as parent", () => {
    const root = doc("root", "Root");
    const child = doc("child", "Child", "root");
    const grandchild = doc("grandchild", "Grandchild", "child");
    const docs = [root, child, grandchild];

    expect(workspaceDocWouldCycle(docs, "root", "root")).toBe(true);
    expect(workspaceDocWouldCycle(docs, "root", "grandchild")).toBe(true);
    expect(workspaceDocWouldCycle(docs, "grandchild", "root")).toBe(false);
    expect(workspaceDocWouldCycle(docs, "child", null)).toBe(false);
  });
});
