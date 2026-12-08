"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Bold, ChevronDown, Heading1, Heading2, Heading3, Image as ImageIcon, Italic, Link2, List, ListOrdered, Paperclip, Plus, Quote, SquareCheck, Minus, Table2, ChevronRight } from "lucide-react";
import TaskDescriptionPreview from "./task-description-preview";
import styles from "./task-list.module.css";

type BlockType = "text" | "heading1" | "heading2" | "heading3" | "bulleted" | "numbered" | "todo" | "quote" | "callout" | "code" | "divider" | "image" | "table" | "toggle";
const BLOCKS: { type: BlockType; label: string; description: string; icon: typeof Heading1; markdown: string }[] = [
  { type: "text", label: "Text", description: "Plain paragraph", icon: Heading3, markdown: "Write something…" },
  { type: "heading1", label: "Heading 1", description: "Large section title", icon: Heading1, markdown: "# Heading" },
  { type: "heading2", label: "Heading 2", description: "Medium section title", icon: Heading2, markdown: "## Heading" },
  { type: "heading3", label: "Heading 3", description: "Small section title", icon: Heading3, markdown: "### Heading" },
  { type: "bulleted", label: "Bulleted list", description: "Unordered list item", icon: List, markdown: "- List item" },
  { type: "numbered", label: "Numbered list", description: "Ordered list item", icon: ListOrdered, markdown: "1. List item" },
  { type: "todo", label: "To-do", description: "Track a checklist item", icon: SquareCheck, markdown: "- [ ] To-do item" },
  { type: "quote", label: "Quote", description: "Highlight a quotation", icon: Quote, markdown: "> Quote" },
  { type: "callout", label: "Callout", description: "Emphasize useful context", icon: Plus, markdown: "> 💡 Callout" },
  { type: "code", label: "Code block", description: "Monospace code sample", icon: ChevronDown, markdown: "```\nCode snippet\n```" },
  { type: "divider", label: "Divider", description: "Separate sections", icon: Minus, markdown: "---" },
  { type: "image", label: "Image", description: "Add an image from a link", icon: ImageIcon, markdown: "![Image description](https://example.com/image.png)" },
  { type: "table", label: "Table", description: "Start a simple table", icon: Table2, markdown: "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |" },
  { type: "toggle", label: "Toggle list", description: "Expandable notes", icon: ChevronRight, markdown: "> [!toggle] Toggle title\n> Add details here" },
];

export default function TaskDescriptionEditor({
  value,
  onChange,
  onBlur,
  onCommit,
  className,
  placeholder = "Add context, acceptance criteria, notes, and links…",
  ariaLabel = "Task description",
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  onCommit?: (value: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const blockButtonRef = useRef<HTMLButtonElement>(null);
  const selectionRef = useRef({ start: 0, end: 0 });
  const [preview, setPreview] = useState(false);
  const [blockMenu, setBlockMenu] = useState(false);
  const [blockSearch, setBlockSearch] = useState("");
  const [blockMenuPosition, setBlockMenuPosition] = useState({ top: 72, left: 24 });
  const [driveLinkOpen, setDriveLinkOpen] = useState(false);
  const [driveUrl, setDriveUrl] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const filteredBlocks = BLOCKS.filter((block) =>
    `${block.label} ${block.description}`.toLowerCase().includes(blockSearch.toLowerCase().trim())
  );

  function insert(before: string, after = "", prefixLine = false): string {
    const input = inputRef.current;
    const start = input?.selectionStart ?? selectionRef.current.start;
    const end = input?.selectionEnd ?? selectionRef.current.end;
    const selected = value.slice(start, end);
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const prefix = prefixLine && start !== lineStart ? "\n" : "";
    const body = selected || (after ? "text" : "");
    const next = `${value.slice(0, start)}${prefix}${before}${body}${after}${value.slice(end)}`;
    const cursor = start + prefix.length + before.length + body.length + after.length;
    onChange(next);
    onCommit?.(next);
    selectionRef.current = { start: cursor, end: cursor };
    requestAnimationFrame(() => {
      const editor = inputRef.current;
      if (editor) { editor.focus(); editor.setSelectionRange(cursor, cursor); }
    });
    return next;
  }

  function addBlock(markdown: string): string {
    const input = inputRef.current;
    const start = input?.selectionStart ?? selectionRef.current.start;
    const end = input?.selectionEnd ?? selectionRef.current.end;
    const beforeText = value.slice(0, start);
    const afterText = value.slice(end);
    const beforeBreak = beforeText && !beforeText.endsWith("\n") ? "\n" : "";
    const afterBreak = afterText && !afterText.startsWith("\n") ? "\n" : "";
    const next = `${beforeText}${beforeBreak}${markdown}${afterBreak}${afterText}`;
    onChange(next);
    onCommit?.(next);
    setBlockMenu(false);
    setBlockSearch("");
    setPreview(false);
    const cursor = start + beforeBreak.length + markdown.length;
    selectionRef.current = { start: cursor, end: cursor };
    requestAnimationFrame(() => {
      const editor = inputRef.current;
      if (editor) { editor.focus(); editor.setSelectionRange(cursor, cursor); }
    });
    return next;
  }

  function openBlockMenu(from: "button" | "slash") {
    const anchor = from === "button" ? blockButtonRef.current : inputRef.current;
    const rect = anchor?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(310, window.innerWidth - 24);
      setBlockMenuPosition({
        top: Math.min(rect.bottom + 7, window.innerHeight - 180),
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      });
    }
    setBlockSearch("");
    setBlockMenu(true);
  }

  function handleSlash(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") { setBlockMenu(false); setBlockSearch(""); }
    if (event.key !== "/" || event.currentTarget.selectionStart !== event.currentTarget.selectionEnd) return;
    const caret = event.currentTarget.selectionStart;
    const previous = value[caret - 1] ?? "";
    const insideWebAddress = /https?:\/\/\S*$/i.test(value.slice(0, caret));
    if ((!previous || !/[\p{L}\p{N}_]/u.test(previous)) && !insideWebAddress) {
      event.preventDefault();
      selectionRef.current = { start: caret, end: caret };
      openBlockMenu("slash");
    }
  }

  function attachDriveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = driveUrl.trim();
    if (!/^https:\/\//i.test(url)) return;
    const markdown = `[${url.includes("drive.google.com") ? "Google Drive file" : "Attached link"}](${url})`;
    const next = addBlock(markdown);
    onCommit?.(next);
    setDriveUrl("");
    setDriveLinkOpen(false);
  }

  function attachLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = linkUrl.trim();
    if (!/^https:\/\//i.test(url)) return;
    const next = insert(`[${linkLabel.trim() || "Link"}](${url})`);
    onCommit?.(next);
    setLinkLabel("");
    setLinkUrl("");
    setLinkOpen(false);
  }

  return (
    <div className={styles.taskDescriptionEditor} data-task-description-editor>
      <div className={`${styles.taskEditorToolbar} ${className ?? ""}`} aria-label="Description blocks and formatting">
        <span className={styles.menuWrap}>
          <button ref={blockButtonRef} type="button" className={styles.addBlockButton} onMouseDown={(event) => event.preventDefault()} onClick={() => blockMenu ? setBlockMenu(false) : openBlockMenu("button")} aria-expanded={blockMenu}><Plus size={15} /> Add block <ChevronDown size={13} /></button>
          {blockMenu && <div className={styles.blockPicker} style={{ position: "fixed", top: blockMenuPosition.top, left: blockMenuPosition.left }} role="menu"><input className={styles.blockSearch} autoFocus value={blockSearch} onChange={(event) => setBlockSearch(event.target.value)} placeholder="Search blocks…" aria-label="Search content blocks" />{filteredBlocks.length ? filteredBlocks.map((block) => { const Icon = block.icon; return <button key={block.type} type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => addBlock(block.markdown)}><Icon size={16} /><span><strong>{block.label}</strong><small>{block.description}</small></span></button>; }) : <p className={styles.blockEmpty}>No matching blocks</p>}</div>}
        </span>
        <i />
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("# ", "", true)} title="Heading 1"><Heading1 size={16} /></button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("## ", "", true)} title="Heading 2"><Heading2 size={16} /></button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("**", "**")} title="Bold"><Bold size={15} /></button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("_", "_")} title="Italic"><Italic size={15} /></button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("- ", "", true)} title="Bulleted list"><List size={16} /></button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insert("1. ", "", true)} title="Numbered list"><ListOrdered size={16} /></button>
        <i />
        <button type="button" className={driveLinkOpen ? styles.editorToolActive : ""} onMouseDown={(event) => event.preventDefault()} onClick={() => setDriveLinkOpen((open) => !open)} title="Attach a Google Drive link"><Paperclip size={15} /><span>Drive</span></button>
        <button type="button" className={linkOpen ? styles.editorToolActive : ""} onMouseDown={(event) => event.preventDefault()} onClick={() => setLinkOpen((open) => !open)} title="Insert a link"><Link2 size={15} /></button>
        <span className={styles.editorToolbarSpacer} />
        <button type="button" className={styles.editorModeButton} onClick={() => { if (!preview) onBlur(); setPreview((open) => !open); }}>{preview ? "Write" : "Preview"}</button>
      </div>
      {driveLinkOpen && <form className={styles.editorInsertForm} onSubmit={attachDriveLink}><input autoFocus type="url" value={driveUrl} onChange={(event) => setDriveUrl(event.target.value)} placeholder="Paste a Google Drive or file link" aria-label="Drive file URL" /><button type="submit" disabled={!/^https:\/\//i.test(driveUrl)}>Attach</button></form>}
      {linkOpen && <form className={styles.editorInsertForm} onSubmit={attachLink}><input value={linkLabel} onChange={(event) => setLinkLabel(event.target.value)} placeholder="Link text" aria-label="Link text" /><input type="url" value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://…" aria-label="Link URL" /><button type="submit" disabled={!/^https:\/\//i.test(linkUrl)}>Insert</button></form>}
      {preview ? (
        <TaskDescriptionPreview value={value} onChange={(next) => { onChange(next); onCommit?.(next); }} />
      ) : (
        <textarea ref={inputRef} className={`${styles.descArea} ${styles.taskEditorArea}`} value={value} placeholder={placeholder} onSelect={(event) => { selectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onClick={(event) => { selectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; }} onChange={(event) => { selectionRef.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }; onChange(event.target.value); }} onBlur={(event) => { const editor = event.currentTarget.closest("[data-task-description-editor]"); if (!editor?.contains(event.relatedTarget as Node | null)) onBlur(); }} onKeyDown={handleSlash} aria-label={ariaLabel} />
      )}
      {!preview && <div className={styles.editorHelp}><span>Type <kbd>/</kbd> on a new line to add a block</span><span>{value.length} characters</span></div>}
    </div>
  );
}
