"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MoreVertical, Search } from "lucide-react";
import { formatDateTime, workflowStatusBadge } from "../lib";
import {
  deleteWorkflow,
  duplicateWorkflow,
  setWorkflowStatus,
} from "./actions";
import ui from "../../ui/ui.module.css";

export type WorkflowListRow = {
  id: string;
  name: string;
  description: string | null;
  triggerLabel: string;
  status: "draft" | "active" | "paused";
  stepCount: number;
  runCount: number;
  runs30d: number;
  failureCount: number;
  lastRunAt: string | null;
  updatedAt: string;
  createdAt: string;
};

const STATUS_LABELS: Record<WorkflowListRow["status"], string> = {
  active: "Published",
  paused: "Paused",
  draft: "Draft",
};

export default function WorkflowsTable({
  rows,
}: {
  rows: WorkflowListRow[];
}) {
  const [query, setQuery] = useState("");
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) ||
        row.triggerLabel.toLowerCase().includes(needle),
    );
  }, [rows, query]);

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <span className={ui.cellMuted}>
          {filtered.length} of {rows.length} workflow
          {rows.length === 1 ? "" : "s"}
        </span>
        <div style={{ flex: "1 1 auto" }} />
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            border: "1px solid var(--tc-border)",
            borderRadius: 10,
            background: "#fff",
            padding: "0 12px",
            minWidth: 240,
          }}
        >
          <Search size={15} style={{ color: "var(--tc-subtle)", flex: "none" }} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search workflows"
            aria-label="Search workflows"
            style={{
              border: "none",
              outline: "none",
              background: "transparent",
              fontSize: 13.5,
              padding: "9px 0",
              width: "100%",
              color: "var(--tc-text)",
            }}
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No workflows match “{query}”</p>
          <p className={ui.emptyText}>
            Try a different search — or clear it to see every workflow.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Runs</th>
                <th>Runs (30d)</th>
                <th>Last run</th>
                <th>Updated</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/control/automation/workflows/${row.id}`}>
                      {row.name}
                    </Link>
                    <div className={ui.cellMuted}>
                      {row.triggerLabel} · {row.stepCount} step
                      {row.stepCount === 1 ? "" : "s"}
                      {row.failureCount > 0
                        ? ` · ${row.failureCount} failed run${row.failureCount === 1 ? "" : "s"}`
                        : ""}
                    </div>
                    {row.description && (
                      <div className={ui.cellMuted}>{row.description}</div>
                    )}
                  </td>
                  <td>
                    <span className={workflowStatusBadge(row.status)}>
                      {STATUS_LABELS[row.status]}
                    </span>
                  </td>
                  <td className={ui.cellMuted}>{row.runCount}</td>
                  <td className={ui.cellMuted}>{row.runs30d}</td>
                  <td className={ui.cellMuted}>
                    {formatDateTime(row.lastRunAt)}
                  </td>
                  <td className={ui.cellMuted}>
                    {formatDateTime(row.updatedAt || null)}
                  </td>
                  <td className={ui.cellMuted}>
                    {formatDateTime(row.createdAt || null)}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div
                      style={{ position: "relative", display: "inline-block" }}
                    >
                      <button
                        type="button"
                        className={`${ui.btnGhost} ${ui.btnSmall}`}
                        aria-label={`Actions for ${row.name}`}
                        aria-expanded={openMenu === row.id}
                        onClick={() =>
                          setOpenMenu(openMenu === row.id ? null : row.id)
                        }
                      >
                        <MoreVertical size={15} />
                      </button>
                      {openMenu === row.id && (
                        <div
                          style={{
                            position: "absolute",
                            right: 0,
                            top: "calc(100% + 6px)",
                            zIndex: 30,
                            background: "#fff",
                            border: "1px solid var(--tc-border)",
                            borderRadius: 12,
                            boxShadow: "var(--tc-shadow)",
                            padding: 5,
                            minWidth: 190,
                            display: "flex",
                            flexDirection: "column",
                            textAlign: "left",
                          }}
                        >
                          <Link
                            href={`/control/automation/workflows/${row.id}`}
                            className={ui.btnGhost}
                            style={{ justifyContent: "flex-start", border: "none" }}
                            onClick={() => setOpenMenu(null)}
                          >
                            Open builder
                          </Link>
                          <Link
                            href={`/control/automation/workflows/${row.id}#test-workflow`}
                            className={ui.btnGhost}
                            style={{ justifyContent: "flex-start", border: "none" }}
                            onClick={() => setOpenMenu(null)}
                          >
                            Test workflow
                          </Link>
                          {row.status === "active" ? (
                            <form action={setWorkflowStatus}>
                              <input type="hidden" name="id" value={row.id} />
                              <input type="hidden" name="status" value="paused" />
                              <button
                                type="submit"
                                className={ui.btnGhost}
                                style={{
                                  justifyContent: "flex-start",
                                  border: "none",
                                  width: "100%",
                                }}
                              >
                                Pause (unpublish)
                              </button>
                            </form>
                          ) : (
                            <form action={setWorkflowStatus}>
                              <input type="hidden" name="id" value={row.id} />
                              <input type="hidden" name="status" value="active" />
                              <button
                                type="submit"
                                className={ui.btnGhost}
                                style={{
                                  justifyContent: "flex-start",
                                  border: "none",
                                  width: "100%",
                                }}
                              >
                                Activate (publish)
                              </button>
                            </form>
                          )}
                          <form action={duplicateWorkflow}>
                            <input type="hidden" name="id" value={row.id} />
                            <button
                              type="submit"
                              className={ui.btnGhost}
                              style={{
                                justifyContent: "flex-start",
                                border: "none",
                                width: "100%",
                              }}
                            >
                              Duplicate
                            </button>
                          </form>
                          <form
                            action={deleteWorkflow}
                            onSubmit={(event) => {
                              if (
                                !window.confirm(
                                  `Delete “${row.name}”? Its execution history stays in the logs, but the workflow itself cannot be restored.`,
                                )
                              ) {
                                event.preventDefault();
                              }
                            }}
                          >
                            <input type="hidden" name="id" value={row.id} />
                            <button
                              type="submit"
                              className={ui.btnDanger}
                              style={{
                                justifyContent: "flex-start",
                                border: "none",
                                width: "100%",
                              }}
                            >
                              Delete
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
