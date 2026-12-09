"use client";

import { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Markdown } from "@/lib/control/markdown";
import type {
  WorkspaceDoc,
  WorkspaceDocOption,
} from "@/types/control/workspace-docs";
import { updateWorkspaceDocInline } from "./actions";
import ui from "../ui/ui.module.css";
import styles from "./docs-files.module.css";

type SaveState =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: string }
  | { kind: "error"; message: string };

type ParentOption = { id: string; label: string };

/**
 * The workspace doc editor, adapted from the project doc
 * editor: rendered Markdown by default; Edit swaps in the
 * title, icon, parent/link selects and the Markdown textarea,
 * all autosaved (debounced) through updateWorkspaceDocInline.
 */
export default function WorkspaceDocEditor({
  doc,
  parentOptions,
  projects,
  companies,
  authorLabel,
}: {
  doc: WorkspaceDoc;
  parentOptions: ParentOption[];
  projects: WorkspaceDocOption[];
  companies: WorkspaceDocOption[];
  authorLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [icon, setIcon] = useState(doc.icon ?? "");
  const [parentId, setParentId] = useState(doc.parent_id ?? "");
  const [projectId, setProjectId] = useState(doc.project_id ?? "");
  const [companyId, setCompanyId] = useState(doc.company_id ?? "");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title, content, icon, parentId, projectId, companyId });
  useEffect(() => {
    latest.current = { title, content, icon, parentId, projectId, companyId };
  });

  const [seenDocId, setSeenDocId] = useState(doc.id);
  if (seenDocId !== doc.id) {
    setSeenDocId(doc.id);
    setTitle(doc.title);
    setContent(doc.content);
    setIcon(doc.icon ?? "");
    setParentId(doc.parent_id ?? "");
    setProjectId(doc.project_id ?? "");
    setCompanyId(doc.company_id ?? "");
    setEditing(false);
    setSaveState({ kind: "idle" });
  }

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function scheduleSave() {
    setSaveState({ kind: "dirty" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void (async () => {
        setSaveState({ kind: "saving" });
        const result = await updateWorkspaceDocInline(doc.id, {
          title: latest.current.title,
          content: latest.current.content,
          icon: latest.current.icon || null,
          parentId: latest.current.parentId || null,
          projectId: latest.current.projectId || null,
          companyId: latest.current.companyId || null,
        });
        if (result.ok) {
          setSaveState({
            kind: "saved",
            at: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
          });
        } else {
          setSaveState({ kind: "error", message: result.error });
        }
      })();
    }, 1000);
  }

  const saveLabel =
    saveState.kind === "saving"
      ? "Saving…"
      : saveState.kind === "saved"
        ? `Saved ${saveState.at}`
        : saveState.kind === "dirty"
          ? "Unsaved changes…"
          : saveState.kind === "error"
            ? saveState.message
            : null;

  const projectName = projects.find((item) => item.id === doc.project_id)?.name;
  const companyName = companies.find((item) => item.id === doc.company_id)?.name;

  return (
    <section>
      <div className={styles.docIcon} aria-hidden>
        {icon || <FileText size={28} />}
      </div>

      <div className={ui.linkRow} style={{ justifyContent: "space-between" }}>
        {editing ? (
          <input
            className={styles.docTitleInput}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              scheduleSave();
            }}
            aria-label="Doc title"
          />
        ) : (
          <h1 className={styles.docEditorTitle}>{title}</h1>
        )}
        <div className={ui.linkRow}>
          {editing && saveLabel && (
            <span
              className={ui.cellMuted}
              style={saveState.kind === "error" ? { color: "#B42318" } : undefined}
              role="status"
            >
              {saveLabel}
            </span>
          )}
          <button
            type="button"
            className={ui.btnQuiet}
            onClick={() => setEditing((value) => !value)}
          >
            {editing ? "Done" : "Edit doc"}
          </button>
        </div>
      </div>

      <p className={ui.panelHint}>
        Last updated {doc.updated_at.slice(0, 10)} · Created by {authorLabel}
        {projectName ? ` · Linked project: ${projectName}` : ""}
        {companyName ? ` · Linked company: ${companyName}` : ""}
        {doc.archived_at ? " · Archived" : ""}
        {editing ? " · Markdown supported, autosaves as you type" : ""}
      </p>

      {editing && (
        <div className={styles.metaGrid}>
          <label className={ui.field}>
            <span className={ui.label}>Icon</span>
            <input
              className={ui.input}
              value={icon}
              maxLength={8}
              placeholder="Optional emoji"
              onChange={(event) => {
                setIcon(event.target.value);
                scheduleSave();
              }}
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Parent doc</span>
            <select
              className={ui.select}
              value={parentId}
              onChange={(event) => {
                setParentId(event.target.value);
                scheduleSave();
              }}
            >
              <option value="">Top level</option>
              {parentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Linked project</span>
            <select
              className={ui.select}
              value={projectId}
              onChange={(event) => {
                setProjectId(event.target.value);
                scheduleSave();
              }}
            >
              <option value="">No project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Linked company</span>
            <select
              className={ui.select}
              value={companyId}
              onChange={(event) => {
                setCompanyId(event.target.value);
                scheduleSave();
              }}
            >
              <option value="">No company</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {editing ? (
        <label className={ui.field} style={{ marginTop: 12 }}>
          <span className={ui.label}>Content (Markdown)</span>
          <textarea
            className={`${ui.textarea} ${styles.docTextarea}`}
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              scheduleSave();
            }}
          />
        </label>
      ) : content.trim() === "" ? (
        <p className={ui.cellMuted} style={{ marginTop: 16 }}>
          This doc is empty — write it with Edit doc above.
        </p>
      ) : (
        <div
          className={`${styles.docBody} ${styles.markdown}`}
          style={{ marginTop: 16 }}
        >
          <Markdown source={content} />
        </div>
      )}
    </section>
  );
}
