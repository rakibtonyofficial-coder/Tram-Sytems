"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Markdown } from "@/lib/control/markdown";
import type { ProjectDoc } from "@/types/control/projects";
import { deleteDoc, updateDocInline } from "./docs-actions";
import detail from "./detail.module.css";
import styles from "../../ui/ui.module.css";

type SaveState =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: string }
  | { kind: "error"; message: string };

/**
 * The open doc: rendered Markdown by default; Edit swaps in the
 * title + content editors with debounced autosave (1s after typing
 * stops) through updateDocInline, with a Saving…/Saved indicator.
 */
export default function DocEditor({
  projectId,
  doc,
  authorLabel,
}: {
  projectId: string;
  doc: ProjectDoc;
  authorLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title: doc.title, content: doc.content });
  useEffect(() => {
    latest.current = { title, content };
  });

  // Reset when navigating to a different doc (render-phase
  // adjustment, the same pattern the task store uses).
  const [seenDocId, setSeenDocId] = useState(doc.id);
  if (seenDocId !== doc.id) {
    setSeenDocId(doc.id);
    setTitle(doc.title);
    setContent(doc.content);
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
        const result = await updateDocInline(projectId, doc.id, {
          title: latest.current.title,
          content: latest.current.content,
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

  return (
    <section className={detail.section}>
      <div className={detail.backRow}>
        <Link
          className={detail.backLink}
          href={`/control/projects/${projectId}?tab=docs`}
        >
          ← All docs
        </Link>
      </div>
      <div
        className={styles.linkRow}
        style={{ justifyContent: "space-between" }}
      >
        {editing ? (
          <input
            className={detail.docTitleInput}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              scheduleSave();
            }}
            aria-label="Doc title"
          />
        ) : (
          <h2 className={detail.docEditorTitle}>{title}</h2>
        )}
        <div className={styles.linkRow}>
          {editing && saveLabel && (
            <span
              className={styles.cellMuted}
              style={
                saveState.kind === "error" ? { color: "#B42318" } : undefined
              }
              role="status"
            >
              {saveLabel}
            </span>
          )}
          <button
            type="button"
            className={styles.btnQuiet}
            onClick={() => setEditing((value) => !value)}
          >
            {editing ? "Done" : "Edit doc"}
          </button>
          <form action={deleteDoc}>
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="doc_id" value={doc.id} />
            <button type="submit" className={styles.btnQuietDanger}>
              Delete doc
            </button>
          </form>
        </div>
      </div>
      <p className={styles.panelHint}>
        Last updated {doc.updated_at.slice(0, 10)} by {authorLabel}
        {editing ? " · Markdown supported, autosaves as you type" : ""}
      </p>
      {editing ? (
        <label className={styles.field} style={{ marginTop: 12 }}>
          <span className={styles.label}>Content (Markdown)</span>
          <textarea
            className={`${styles.textarea} ${detail.docTextarea}`}
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              scheduleSave();
            }}
          />
        </label>
      ) : content.trim() === "" ? (
        <p className={styles.cellMuted}>
          This doc is empty — write it with Edit doc above.
        </p>
      ) : (
        <div className={`${detail.docBody} ${detail.markdown}`}>
          <Markdown source={content} />
        </div>
      )}
    </section>
  );
}
