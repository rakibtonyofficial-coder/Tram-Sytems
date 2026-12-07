"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMinutes } from "@/lib/control/people";
import {
  addDependencyInline,
  addTaskCommentInline,
  deleteTaskCommentInline,
  editTaskCommentInline,
  logTimeInline,
  removeDependencyInline,
  type TaskDetailEntry,
} from "../tasks/inline-actions";
import {
  statusMeta,
  type TaskDependencyRef,
  type TaskDetailComment,
} from "@/types/control/task-view";
import { Avatar, Menu, StatusPill } from "./task-bits";
import { makeTempId } from "./task-list";
import styles from "./task-list.module.css";

/* ============================================================
   Sections shared by the task modal and the full task page:
   the comments thread (optimistic post + own-comment edit /
   delete) and the dependencies block (blocked-by picker +
   blocking list). Each owns its optimistic state, seeded from
   props and remounted per task (callers pass key={task.id});
   changes are reported up so the parent can sync the store
   (blocker counts) and its own detail state.
   ============================================================ */

export function CommentsSection({
  taskId,
  currentUserId,
  currentUserName,
  initialComments,
  loading = false,
  onError,
}: {
  taskId: string;
  currentUserId: string;
  currentUserName: string;
  initialComments: TaskDetailComment[];
  loading?: boolean;
  onError: (message: string) => void;
}) {
  const [comments, setComments] = useState(initialComments);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function postComment() {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    setDraft("");
    const tempId = makeTempId("comment");
    const temp: TaskDetailComment = {
      id: tempId,
      body,
      createdAt: new Date().toISOString(),
      authorId: currentUserId,
      authorName: currentUserName,
    };
    setComments((current) => [...current, temp]);
    try {
      const result = await addTaskCommentInline(taskId, body);
      if (result.ok) {
        setComments((current) =>
          current.map((comment) =>
            comment.id === tempId ? result.comment : comment
          )
        );
      } else {
        setComments((current) =>
          current.filter((comment) => comment.id !== tempId)
        );
        setDraft(body);
        onError(result.error);
      }
    } catch {
      setComments((current) =>
        current.filter((comment) => comment.id !== tempId)
      );
      setDraft(body);
      onError("Could not save. Your change was undone.");
    } finally {
      setPosting(false);
    }
  }

  async function saveEdit(comment: TaskDetailComment) {
    const body = editDraft.trim();
    if (!body) return;
    const previous = comment.body;
    setEditingId(null);
    setComments((current) =>
      current.map((item) =>
        item.id === comment.id ? { ...item, body } : item
      )
    );
    const result = await editTaskCommentInline(comment.id, body);
    if (!result.ok) {
      setComments((current) =>
        current.map((item) =>
          item.id === comment.id ? { ...item, body: previous } : item
        )
      );
      onError(result.error);
    }
  }

  async function deleteComment(comment: TaskDetailComment) {
    const previous = comments;
    setConfirmDeleteId(null);
    setComments((current) =>
      current.filter((item) => item.id !== comment.id)
    );
    const result = await deleteTaskCommentInline(comment.id);
    if (!result.ok) {
      setComments(previous);
      onError(result.error);
    }
  }

  return (
    <div>
      {loading ? (
        <p className={styles.loadingNote}>Loading comments…</p>
      ) : comments.length === 0 ? (
        <p className={styles.muted}>
          No comments yet. Start the thread below.
        </p>
      ) : (
        <div>
          {comments.map((comment) => {
            const own = comment.authorId === currentUserId;
            return (
              <div key={comment.id} className={styles.commentRow}>
                <Avatar
                  userId={comment.authorId}
                  name={comment.authorName}
                  size={26}
                />
                <div className={styles.commentBody}>
                  <p className={styles.commentMeta}>
                    <strong>{comment.authorName}</strong>
                    <span>
                      {new Date(comment.createdAt).toLocaleString()}
                    </span>
                    {own && editingId !== comment.id && (
                      <>
                        <button
                          type="button"
                          className={styles.commentAction}
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditDraft(comment.body);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Edit
                        </button>
                        {confirmDeleteId === comment.id ? (
                          <>
                            <button
                              type="button"
                              className={`${styles.commentAction} ${styles.commentActionDanger}`}
                              onClick={() => void deleteComment(comment)}
                            >
                              Confirm delete
                            </button>
                            <button
                              type="button"
                              className={styles.commentAction}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={styles.commentAction}
                            onClick={() => setConfirmDeleteId(comment.id)}
                          >
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </p>
                  {editingId === comment.id ? (
                    <div className={styles.commentEdit}>
                      <textarea
                        className={styles.commentInput}
                        value={editDraft}
                        autoFocus
                        onChange={(event) => setEditDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            (event.metaKey || event.ctrlKey)
                          ) {
                            event.preventDefault();
                            void saveEdit(comment);
                          }
                          if (event.key === "Escape") setEditingId(null);
                        }}
                      />
                      <div className={styles.menuRow}>
                        <button
                          type="button"
                          className={styles.postBtn}
                          onClick={() => void saveEdit(comment)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={styles.chipBtn}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className={styles.commentText}>{comment.body}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className={styles.commentComposer}>
        <textarea
          className={styles.commentInput}
          value={draft}
          placeholder="Update, question, decision…"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void postComment();
            }
          }}
        />
        <button
          type="button"
          className={styles.postBtn}
          disabled={posting || !draft.trim()}
          onClick={() => void postComment()}
        >
          {posting ? "Posting…" : "Post"}
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   Dependencies
   ============================================================ */

export type DependencyState = {
  blockedBy: TaskDependencyRef[];
  blocking: TaskDependencyRef[];
  candidates: TaskDependencyRef[];
};

function openCountOf(blockedBy: TaskDependencyRef[]): number {
  return blockedBy.filter(
    (ref) => ref.status !== "done" && ref.status !== "cancelled"
  ).length;
}

export function DependenciesSection({
  taskId,
  initial,
  onChange,
  onError,
}: {
  taskId: string;
  initial: DependencyState;
  /** Fired after every optimistic change with the new state and
   *  the task's open-blocker count (for the store badge). */
  onChange: (next: DependencyState, openBlockerCount: number) => void;
  onError: (message: string) => void;
}) {
  const [state, setState] = useState(initial);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");

  function apply(next: DependencyState) {
    setState(next);
    onChange(next, openCountOf(next.blockedBy));
  }

  async function addBlocker(candidate: TaskDependencyRef) {
    setPickerOpen(false);
    setQuery("");
    const previous = state;
    const next: DependencyState = {
      blockedBy: [...state.blockedBy, candidate],
      blocking: state.blocking,
      candidates: state.candidates.filter((item) => item.id !== candidate.id),
    };
    apply(next);
    const result = await addDependencyInline(taskId, candidate.id);
    if (!result.ok) {
      apply(previous);
      onError(result.error);
    }
  }

  async function removeBlocker(blocker: TaskDependencyRef) {
    const previous = state;
    const next: DependencyState = {
      blockedBy: state.blockedBy.filter((item) => item.id !== blocker.id),
      blocking: state.blocking,
      candidates: [...state.candidates, blocker].sort((a, b) =>
        a.title.localeCompare(b.title)
      ),
    };
    apply(next);
    const result = await removeDependencyInline(taskId, blocker.id);
    if (!result.ok) {
      apply(previous);
      onError(result.error);
    }
  }

  const filteredCandidates = state.candidates.filter((candidate) =>
    candidate.title.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div>
      {state.blockedBy.length === 0 ? (
        <p className={styles.muted}>Not waiting on anything.</p>
      ) : (
        <div>
          {state.blockedBy.map((blocker) => (
            <div key={blocker.id} className={styles.depRow}>
              <Link
                href={`/control/projects/${blocker.projectId}/tasks/${blocker.id}`}
                className={styles.depTitle}
              >
                {blocker.title}
              </Link>
              <StatusPill status={blocker.status} />
              <button
                type="button"
                className={styles.subDelete}
                onClick={() => void removeBlocker(blocker)}
                aria-label={`Remove blocker ${blocker.title}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <span className={styles.menuWrap} style={{ marginTop: 8, display: "inline-block" }}>
        <button
          type="button"
          className={styles.chipBtn}
          onClick={() => setPickerOpen((open) => !open)}
          aria-expanded={pickerOpen}
        >
          + Add blocker
        </button>
        <Menu open={pickerOpen} onClose={() => setPickerOpen(false)}>
          <div className={styles.menuPad}>
            <input
              className={styles.menuInput}
              value={query}
              placeholder="Search this project's tasks…"
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search blocker candidates"
            />
          </div>
          <div className={styles.depPickerList}>
            {filteredCandidates.length === 0 ? (
              <p className={styles.muted} style={{ padding: "4px 10px" }}>
                No other tasks in this project.
              </p>
            ) : (
              filteredCandidates.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  className={styles.menuItem}
                  onClick={() => void addBlocker(candidate)}
                >
                  <span
                    className={styles.pillDot}
                    style={{ background: statusMeta(candidate.status).color }}
                  />
                  {candidate.title}
                </button>
              ))
            )}
          </div>
        </Menu>
      </span>

      {state.blocking.length > 0 && (
        <>
          <p className={styles.railLabel} style={{ marginTop: 14 }}>
            Blocking
          </p>
          <div>
            {state.blocking.map((dependent) => (
              <div key={dependent.id} className={styles.depRow}>
                <Link
                  href={`/control/projects/${dependent.projectId}/tasks/${dependent.id}`}
                  className={styles.depTitle}
                >
                  {dependent.title}
                </Link>
                <StatusPill status={dependent.status} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================
   Manual time entry (shared form: minutes + optional note).
   The caller owns the entries list and applies the result.
   ============================================================ */

export function ManualTimeForm({
  taskId,
  onLogged,
  onError,
}: {
  taskId: string;
  onLogged: (entry: TaskDetailEntry) => void;
  onError: (message: string) => void;
}) {
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const parsed = Number.parseInt(minutes, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onError("Enter a valid number of minutes.");
      return;
    }
    setBusy(true);
    const result = await logTimeInline(taskId, parsed, note);
    setBusy(false);
    if (result.ok) {
      setMinutes("");
      setNote("");
      onLogged(result.entry);
    } else {
      onError(result.error);
    }
  }

  return (
    <div className={styles.manualTime}>
      <input
        type="number"
        min="1"
        step="5"
        className={styles.menuInput}
        placeholder="Minutes"
        value={minutes}
        onChange={(event) => setMinutes(event.target.value)}
        aria-label="Minutes to log"
      />
      <input
        type="text"
        className={styles.menuInput}
        placeholder="Note (optional)"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
        }}
        aria-label="Time entry note"
      />
      <button
        type="button"
        className={styles.chipBtn}
        disabled={busy}
        onClick={() => void submit()}
      >
        {busy ? "Logging…" : "Log time"}
      </button>
      {minutes && Number.parseInt(minutes, 10) > 0 && (
        <span className={styles.muted}>
          = {formatMinutes(Number.parseInt(minutes, 10) || 0)}
        </span>
      )}
    </div>
  );
}
