"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { updateTaskBlocksInline } from "../tasks/inline-actions";
import type { TaskBlock, TaskBlockType } from "@/types/control/task-view";
import { Menu } from "./task-bits";
import styles from "./task-block-editor.module.css";

/**
 * Notion-style block editor for a task's own page. Borderless
 * rows; hover reveals a "+" (add a block below) and a drag handle
 * (reorder — drops resolve in onDragEnd only); each row has a ⋯
 * menu to change type, duplicate or delete. Enter starts a new
 * block below. Saves are debounced (900ms) through
 * updateTaskBlocksInline, which also refreshes the task's
 * plain-text description from the blocks.
 */

const BLOCK_TYPE_LABELS: { type: TaskBlockType; label: string }[] = [
  { type: "text", label: "Text" },
  { type: "heading", label: "Heading" },
  { type: "todo", label: "To-do" },
  { type: "bullet", label: "Bullet" },
  { type: "quote", label: "Quote" },
  { type: "divider", label: "Divider" },
];

const PLACEHOLDERS: Record<TaskBlockType, string> = {
  text: "Type something…",
  heading: "Heading",
  todo: "To-do",
  bullet: "List item",
  quote: "Quote",
  divider: "",
};

let blockCounter = 0;
function newBlockId(): string {
  blockCounter += 1;
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `block-${Date.now().toString(36)}-${blockCounter}`;
}

function makeBlock(type: TaskBlockType): TaskBlock {
  return { id: newBlockId(), type, text: "", checked: false };
}

type SaveState =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: string }
  | { kind: "error"; message: string };

export default function TaskBlockEditor({
  taskId,
  initialBlocks,
  onError,
}: {
  taskId: string;
  initialBlocks: TaskBlock[];
  onError: (message: string) => void;
}) {
  const [blocks, setBlocks] = useState<TaskBlock[]>(initialBlocks);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [focusRequest, setFocusRequest] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(blocks);
  const inputRefs = useRef(new Map<string, HTMLTextAreaElement>());

  useEffect(() => {
    latest.current = blocks;
  });

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!focusRequest) return;
    const el = inputRefs.current.get(focusRequest.id);
    if (el) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  }, [focusRequest, blocks]);

  function setFocusId(id: string) {
    setFocusRequest((current) => ({ id, seq: (current?.seq ?? 0) + 1 }));
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  function scheduleSave() {
    setSaveState({ kind: "dirty" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void (async () => {
        setSaveState({ kind: "saving" });
        const result = await updateTaskBlocksInline(taskId, latest.current);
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
          onError(result.error);
        }
      })();
    }, 900);
  }

  function commit(next: TaskBlock[], focus?: string) {
    setBlocks(next);
    if (focus) setFocusId(focus);
    scheduleSave();
  }

  function insertBelow(afterId: string | null, type: TaskBlockType) {
    const block = makeBlock(type);
    if (afterId === null) {
      commit([...blocks, block], block.id);
      return;
    }
    const index = blocks.findIndex((item) => item.id === afterId);
    const next = [...blocks];
    next.splice(index + 1, 0, block);
    commit(next, block.id);
  }

  function updateBlock(id: string, patch: Partial<TaskBlock>, save = true) {
    setBlocks((current) =>
      current.map((block) => (block.id === id ? { ...block, ...patch } : block))
    );
    if (save) scheduleSave();
  }

  function removeBlock(id: string) {
    if (blocks.length <= 1) {
      commit([{ ...blocks[0], type: "text", text: "", checked: false }]);
      return;
    }
    const index = blocks.findIndex((block) => block.id === id);
    const next = blocks.filter((block) => block.id !== id);
    const focusTarget = next[Math.max(0, index - 1)];
    commit(next, focusTarget?.id);
  }

  function duplicateBlock(id: string) {
    const index = blocks.findIndex((block) => block.id === id);
    if (index < 0) return;
    const copy: TaskBlock = { ...blocks[index], id: newBlockId() };
    const next = [...blocks];
    next.splice(index + 1, 0, copy);
    commit(next, copy.id);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = blocks.findIndex((block) => block.id === active.id);
    const to = blocks.findIndex((block) => block.id === over.id);
    if (from < 0 || to < 0) return;
    commit(arrayMove(blocks, from, to));
  }

  function handleEnter(block: TaskBlock) {
    if ((block.type === "todo" || block.type === "bullet") && !(block.text ?? "").trim()) {
      // Enter on an empty list item ends the list (Notion behaviour).
      updateBlock(block.id, { type: "text" });
      setFocusId(block.id);
      return;
    }
    const nextType: TaskBlockType =
      block.type === "todo" ? "todo" : block.type === "bullet" ? "bullet" : "text";
    insertBelow(block.id, nextType);
  }

  function handleBackspace(block: TaskBlock) {
    if ((block.text ?? "") === "" && blocks.length > 1) {
      removeBlock(block.id);
    }
  }

  const todos = blocks.filter((block) => block.type === "todo");
  const todosDone = todos.filter((block) => block.checked).length;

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
    <div className={styles.editor}>
      <div className={styles.editorHead}>
        {todos.length > 0 ? (
          <span className={styles.progress}>
            {todosDone} of {todos.length} done
            <span className={styles.progressTrack}>
              <span
                className={styles.progressFill}
                style={{ width: `${Math.round((todosDone / todos.length) * 100)}%` }}
              />
            </span>
          </span>
        ) : (
          <span />
        )}
        {saveLabel && (
          <span
            className={styles.saveState}
            style={saveState.kind === "error" ? { color: "#B42318" } : undefined}
            role="status"
          >
            {saveLabel}
          </span>
        )}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={blocks.map((block) => block.id)}
          strategy={verticalListSortingStrategy}
        >
          {blocks.map((block) => (
            <BlockRow
              key={block.id}
              block={block}
              registerInput={(id, el) => {
                if (el) inputRefs.current.set(id, el);
                else inputRefs.current.delete(id);
              }}
              onTextChange={(text) => updateBlock(block.id, { text })}
              onToggleChecked={(checked) => updateBlock(block.id, { checked })}
              onEnter={() => handleEnter(block)}
              onBackspaceEmpty={() => handleBackspace(block)}
              onAddBelow={() => insertBelow(block.id, "text")}
              onTurnInto={(type) => {
                updateBlock(block.id, {
                  type,
                  text: type === "divider" ? "" : (block.text ?? ""),
                  checked: type === "todo" ? (block.checked ?? false) : false,
                });
                setFocusId(block.id);
              }}
              onDuplicate={() => duplicateBlock(block.id)}
              onDelete={() => removeBlock(block.id)}
            />
          ))}
        </SortableContext>
      </DndContext>

      <span className={styles.addWrap}>
        <button
          type="button"
          className={styles.addBlockBtn}
          onClick={() => setAddMenuOpen((open) => !open)}
          aria-expanded={addMenuOpen}
        >
          <Plus size={14} /> Add block
        </button>
        <Menu open={addMenuOpen} onClose={() => setAddMenuOpen(false)}>
          {BLOCK_TYPE_LABELS.map((item) => (
            <button
              key={item.type}
              type="button"
              className={styles.menuItemBtn}
              onClick={() => {
                setAddMenuOpen(false);
                insertBelow(null, item.type);
              }}
            >
              {item.label}
            </button>
          ))}
        </Menu>
      </span>
    </div>
  );
}

function BlockRow({
  block,
  registerInput,
  onTextChange,
  onToggleChecked,
  onEnter,
  onBackspaceEmpty,
  onAddBelow,
  onTurnInto,
  onDuplicate,
  onDelete,
}: {
  block: TaskBlock;
  registerInput: (id: string, el: HTMLTextAreaElement | null) => void;
  onTextChange: (text: string) => void;
  onToggleChecked: (checked: boolean) => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onAddBelow: () => void;
  onTurnInto: (type: TaskBlockType) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });

  const textClass =
    block.type === "heading"
      ? styles.headingText
      : block.type === "quote"
        ? styles.quoteText
        : block.type === "todo" && block.checked
          ? styles.todoDoneText
          : styles.bodyText;

  return (
    <div
      ref={setNodeRef}
      className={styles.row}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : undefined,
      }}
    >
      <span className={styles.rowControls}>
        <button
          type="button"
          className={styles.controlBtn}
          onClick={onAddBelow}
          aria-label="Add a block below"
          title="Add a block below"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className={`${styles.controlBtn} ${styles.dragHandle}`}
          {...attributes}
          {...listeners}
          aria-label="Drag to reorder"
          title="Drag to reorder"
        >
          <GripVertical size={14} />
        </button>
      </span>

      {block.type === "todo" && (
        <input
          type="checkbox"
          className={styles.todoCheck}
          checked={block.checked ?? false}
          onChange={(event) => onToggleChecked(event.target.checked)}
          aria-label="Mark to-do done"
        />
      )}
      {block.type === "bullet" && (
        <span className={styles.bulletMark} aria-hidden="true">
          •
        </span>
      )}

      {block.type === "divider" ? (
        <span className={styles.dividerLine} aria-hidden="true" />
      ) : (
        <textarea
          ref={(el) => {
            registerInput(block.id, el);
            if (el) {
              el.style.height = "auto";
              el.style.height = `${el.scrollHeight}px`;
            }
          }}
          className={`${styles.blockInput} ${textClass}`}
          value={block.text ?? ""}
          rows={1}
          placeholder={PLACEHOLDERS[block.type]}
          aria-label={`${block.type} block`}
          onChange={(event) => {
            onTextChange(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${event.target.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              onEnter();
            }
            if (event.key === "Backspace") {
              if ((block.text ?? "") === "") {
                event.preventDefault();
                onBackspaceEmpty();
              }
            }
          }}
        />
      )}

      <span className={styles.menuWrap}>
        <button
          type="button"
          className={styles.controlBtn}
          onClick={() => setMenuOpen((open) => !open)}
          aria-label="Block options"
          aria-expanded={menuOpen}
        >
          <MoreHorizontal size={14} />
        </button>
        <Menu open={menuOpen} onClose={() => setMenuOpen(false)} align="right">
          <p className={styles.menuLabel}>Turn into</p>
          {BLOCK_TYPE_LABELS.filter((item) => item.type !== block.type).map(
            (item) => (
              <button
                key={item.type}
                type="button"
                className={styles.menuItemBtn}
                onClick={() => {
                  setMenuOpen(false);
                  onTurnInto(item.type);
                }}
              >
                {item.label}
              </button>
            )
          )}
          <button
            type="button"
            className={styles.menuItemBtn}
            onClick={() => {
              setMenuOpen(false);
              onDuplicate();
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={`${styles.menuItemBtn} ${styles.menuItemDanger}`}
            onClick={() => {
              setMenuOpen(false);
              onDelete();
            }}
          >
            Delete
          </button>
        </Menu>
      </span>
    </div>
  );
}
