"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Columns2,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  Monitor,
  MousePointerClick,
  PanelTop,
  Plus,
  Quote,
  Smartphone,
  Tag,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  SECTION_TYPES,
  defaultSection,
  propColumns,
  type PageSection,
  type SectionType,
} from "@/types/control/pages";
import { SectionFields, type FormOption } from "./section-editor";
import { getFormsInline } from "./inline-actions";
import BuilderCanvas, { BlockDragPreview } from "./builder-canvas";
import {
  ROOT_CONTAINER,
  columnContainerId,
  duplicateBlock,
  insertBlock,
  listContainers,
  locateBlock,
  moveBlock,
  parseColumnContainer,
  patchBlockItems,
  patchBlockProps,
  removeBlock,
  withContainers,
  type Selection,
} from "./builder-tree";
import SoonBadge from "../ui/soon-badge";
import ui from "../ui/ui.module.css";
import styles from "./builder.module.css";

type BlockMeta = {
  icon: typeof PanelTop;
  blurb: string;
};

const BLOCK_META: Record<SectionType, BlockMeta> = {
  hero: {
    icon: PanelTop,
    blurb: "Big headline, supporting text and a call-to-action button.",
  },
  richtext: {
    icon: AlignLeft,
    blurb: "A heading and a paragraph — about sections, stories, details.",
  },
  features: {
    icon: LayoutGrid,
    blurb: "A grid of benefits, services or reasons to choose you.",
  },
  testimonials: {
    icon: Quote,
    blurb: "Client quotes with names and roles for social proof.",
  },
  pricing: {
    icon: Tag,
    blurb: "Plans side by side with prices and feature lists.",
  },
  faq: {
    icon: HelpCircle,
    blurb: "Questions and answers that remove buying friction.",
  },
  cta: {
    icon: MousePointerClick,
    blurb: "A bold closing band with one clear button.",
  },
  form: {
    icon: ClipboardList,
    blurb: "Embed a form you built in Marketing → Forms.",
  },
  lead_form: {
    icon: UserPlus,
    blurb: "Lead or booking capture straight into CRM → Leads. Nothing to link.",
  },
  columns: {
    icon: Columns2,
    blurb: "A row of 2–4 columns — drop other elements inside each one.",
  },
};

function blockLabel(type: SectionType): string {
  return SECTION_TYPES.find((entry) => entry.value === type)?.label ?? type;
}

export type SitePageOption = {
  id: string;
  title: string;
  slug: string;
  is_published: boolean;
};

/** Save button with an instant pending state (the save itself is a
 *  form post that lands back here with ?saved=1). */
function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={ui.btnPrimary} disabled={pending}>
      {pending ? "Saving…" : "Save page"}
    </button>
  );
}

type ActiveDrag =
  | { kind: "block"; id: string }
  | { kind: "palette"; type: SectionType }
  | null;

/** One element in the Elements palette: drag it onto the canvas, or
 *  click to append it (into the targeted column, when one is set). */
function PaletteItem({
  type,
  disabled,
  suppressClickRef,
  onAdd,
}: {
  type: SectionType;
  disabled: boolean;
  suppressClickRef: { current: boolean };
  onAdd: (type: SectionType) => void;
}) {
  const meta = BLOCK_META[type];
  const Icon = meta.icon;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
    data: { paletteType: type },
    disabled,
  });

  return (
    <button
      type="button"
      ref={setNodeRef}
      className={`${styles.paletteCard} ${disabled ? styles.paletteCardDisabled : ""}`}
      style={{ opacity: isDragging ? 0.45 : undefined }}
      disabled={disabled}
      {...listeners}
      {...attributes}
      onClick={() => {
        // A completed palette drag also produces a click on pointer
        // release in some browsers — swallow exactly that one.
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        onAdd(type);
      }}
    >
      <Icon size={17} aria-hidden style={{ flexShrink: 0 }} />
      <span className={styles.paletteCardText}>
        <span className={styles.paletteCardLabel}>{blockLabel(type)}</span>
        <span className={styles.paletteCardBlurb}>{meta.blurb}</span>
      </span>
      <GripVertical size={14} aria-hidden style={{ flexShrink: 0, opacity: 0.5 }} />
    </button>
  );
}

/**
 * Builder-style page editor with a drag & drop canvas: Elements
 * palette / live canvas (the real public renderer, every block
 * selectable and draggable, columns containers included) /
 * settings for the selected block. The Outline tab keeps the
 * classic list as a fallback. It renders INSIDE the page settings
 * form — the hidden sections_json input is what updatePage reads.
 */
export default function PageBuilder({
  initialSections,
  pageId,
  pageTitle,
  pageSlug,
  pagePublished,
  siteName,
  sitePublished,
  siteAccent,
  sitePages,
}: {
  initialSections: PageSection[];
  pageId: string;
  pageTitle: string;
  pageSlug: string;
  pagePublished: boolean;
  siteName: string;
  sitePublished: boolean;
  siteAccent?: string;
  sitePages: SitePageOption[];
}) {
  const router = useRouter();
  const [sections, setSections] = useState<PageSection[]>(initialSections);
  const [selection, setSelection] = useState<Selection | null>(() =>
    initialSections.length > 0
      ? { id: initialSections[0].id, parentId: null }
      : null
  );
  const [published, setPublished] = useState<boolean>(pagePublished);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [leftTab, setLeftTab] = useState<"elements" | "outline">("outline");
  /** Container a palette click should insert into (set by a
   *  column's "Add element" button); null = append to the page. */
  const [insertTarget, setInsertTarget] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag>(null);
  const dragSnapshot = useRef<PageSection[] | null>(null);
  const suppressPaletteClick = useRef(false);
  const dragIndex = useRef<number | null>(null);
  const [draggingRow, setDraggingRow] = useState<number | null>(null);

  // Form options load ON DEMAND: they only matter when a form
  // block's settings are open, so they stay out of the builder's
  // first server load entirely. null = not fetched yet; the first
  // selection of a form block (existing or just added — both change
  // the selected block) fetches the list once via getFormsInline.
  const [forms, setForms] = useState<FormOption[] | null>(null);
  const formsRequested = useRef(false);

  const selectedLocated = selection
    ? locateBlock(sections, selection.id)
    : null;
  const selectedSection = selectedLocated?.section ?? null;
  const isLive = published && sitePublished;

  const selectedType = selectedSection?.type;
  useEffect(() => {
    if (selectedType !== "form" || forms !== null || formsRequested.current) {
      return;
    }
    formsRequested.current = true;
    let cancelled = false;
    getFormsInline().then((result) => {
      if (cancelled) return;
      // On failure fall back to an empty list (the select shows
      // its placeholder) rather than blocking the builder.
      setForms(result.ok ? result.forms : []);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedType, forms]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  /* ── Block operations (tree-wide, id-based) ─────────────────── */

  function addBlock(type: SectionType, containerId: string, index?: number) {
    const block = defaultSection(type);
    setSections((current) => insertBlock(current, containerId, block, index));
    const parent = parseColumnContainer(containerId);
    setSelection({ id: block.id, parentId: parent?.sectionId ?? null });
    return block;
  }

  function handlePaletteAdd(type: SectionType) {
    if (insertTarget) {
      if (type === "columns" && insertTarget !== ROOT_CONTAINER) return;
      addBlock(type, insertTarget);
      setInsertTarget(null);
    } else {
      addBlock(type, ROOT_CONTAINER);
    }
  }

  function handleAddToColumn(sectionId: string, columnIndex: number) {
    setInsertTarget(columnContainerId(sectionId, columnIndex));
    setSelection({ id: sectionId, parentId: null });
    setLeftTab("elements");
  }

  function handleRemove(id: string) {
    const located = locateBlock(sections, id);
    if (!located) return;
    const containers = listContainers(sections);
    const siblings = (containers.get(located.containerId) ?? []).filter(
      (entry) => entry.id !== id
    );
    const neighbour =
      siblings[Math.min(located.index, siblings.length - 1)] ?? null;
    const selectionInside =
      selection &&
      (selection.id === id || selection.parentId === id)
        ? selection
        : null;
    setSections((current) => removeBlock(current, id));
    if (selectionInside) {
      if (neighbour) {
        setSelection({
          id: neighbour.id,
          parentId: located.parent?.id ?? null,
        });
      } else if (located.parent) {
        setSelection({ id: located.parent.id, parentId: null });
      } else {
        setSelection(null);
      }
    }
  }

  function handleDuplicate(id: string) {
    const result = duplicateBlock(sections, id);
    if (!result) return;
    const located = locateBlock(sections, id);
    setSections(result.sections);
    setSelection({
      id: result.clone.id,
      parentId: located?.parent?.id ?? null,
    });
  }

  function handleMove(id: string, direction: -1 | 1) {
    setSections((current) => moveBlock(current, id, direction));
  }

  /* ── Drag & drop (dnd-kit, one context for palette + canvas) ── */

  /** Resolve a drop target (sortable item or container) to a
   *  container + insertion index. */
  function resolveDropTarget(
    overId: string
  ): { containerId: string; index: number; overItem: boolean } | null {
    if (overId === ROOT_CONTAINER || parseColumnContainer(overId)) {
      const list = listContainers(sections).get(overId);
      if (!list) return null;
      return { containerId: overId, index: list.length, overItem: false };
    }
    const located = locateBlock(sections, overId);
    if (!located) return null;
    return {
      containerId: located.containerId,
      index: located.index,
      overItem: true,
    };
  }

  function onDragStart(event: DragStartEvent) {
    const paletteType = event.active.data.current?.paletteType as
      | SectionType
      | undefined;
    if (paletteType) {
      setActiveDrag({ kind: "palette", type: paletteType });
      return;
    }
    dragSnapshot.current = sections;
    setActiveDrag({ kind: "block", id: String(event.active.id) });
  }

  function onDragOver(event: DragOverEvent) {
    if (!activeDrag || activeDrag.kind !== "block" || !event.over) return;
    const activeLocated = locateBlock(sections, activeDrag.id);
    if (!activeLocated) return;
    const target = resolveDropTarget(String(event.over.id));
    if (!target || target.containerId === activeLocated.containerId) return;
    // Columns blocks live at the top level only — never move one
    // into a column (which also rules out dropping it into itself).
    if (
      activeLocated.section.type === "columns" &&
      target.containerId !== ROOT_CONTAINER
    ) {
      return;
    }
    const containers = listContainers(sections);
    const source = containers.get(activeLocated.containerId);
    const destination = containers.get(target.containerId);
    if (!source || !destination) return;
    const nextSource = source.filter((entry) => entry.id !== activeDrag.id);
    const nextDestination = [...destination];
    nextDestination.splice(
      Math.min(target.index, nextDestination.length),
      0,
      activeLocated.section
    );
    containers.set(activeLocated.containerId, nextSource);
    containers.set(target.containerId, nextDestination);
    setSections((current) => withContainers(current, containers));
  }

  function onDragEnd(event: DragEndEvent) {
    const drag = activeDrag;
    setActiveDrag(null);
    if (!drag) return;

    if (drag.kind === "palette") {
      if (!event.over) return;
      const target = resolveDropTarget(String(event.over.id));
      if (!target) return;
      if (drag.type === "columns" && target.containerId !== ROOT_CONTAINER) {
        return;
      }
      let index = target.index;
      if (target.overItem) {
        // Insert after the hovered block when the pointer is in
        // its lower half, before it otherwise.
        const translated = event.active.rect.current.translated;
        if (
          translated &&
          translated.top + translated.height / 2 >
            event.over.rect.top + event.over.rect.height / 2
        ) {
          index += 1;
        }
      }
      addBlock(drag.type, target.containerId, index);
      setInsertTarget(null);
      suppressPaletteClick.current = true;
      return;
    }

    // Block drag: dropping outside any target restores the
    // pre-drag tree (dragOver may have live-moved the block).
    if (!event.over) {
      if (dragSnapshot.current) setSections(dragSnapshot.current);
      dragSnapshot.current = null;
      return;
    }
    dragSnapshot.current = null;

    const activeLocated = locateBlock(sections, drag.id);
    if (!activeLocated) return;
    const overId = String(event.over.id);
    const overLocated = locateBlock(sections, overId);

    if (overLocated && overLocated.containerId === activeLocated.containerId) {
      if (overLocated.index !== activeLocated.index) {
        const containers = listContainers(sections);
        const list = [...(containers.get(activeLocated.containerId) ?? [])];
        const [moved] = list.splice(activeLocated.index, 1);
        list.splice(overLocated.index, 0, moved);
        containers.set(activeLocated.containerId, list);
        setSections((current) => withContainers(current, containers));
      }
      setSelection({
        id: drag.id,
        parentId: activeLocated.parent?.id ?? null,
      });
      return;
    }

    // Cross-container drops were already applied live in
    // dragOver; dropping on the container itself settles the
    // block at the end of that container.
    const target = resolveDropTarget(overId);
    if (target && target.containerId !== activeLocated.containerId) {
      const containers = listContainers(sections);
      const source = containers.get(activeLocated.containerId);
      const destination = containers.get(target.containerId);
      if (source && destination) {
        const nextSource = source.filter((entry) => entry.id !== drag.id);
        const nextDestination = destination.filter(
          (entry) => entry.id !== drag.id
        );
        nextDestination.push(activeLocated.section);
        containers.set(activeLocated.containerId, nextSource);
        containers.set(target.containerId, nextDestination);
        setSections((current) => withContainers(current, containers));
      }
      const parent = parseColumnContainer(target.containerId);
      setSelection({ id: drag.id, parentId: parent?.sectionId ?? null });
    }
  }

  function onDragCancel() {
    if (dragSnapshot.current) setSections(dragSnapshot.current);
    dragSnapshot.current = null;
    setActiveDrag(null);
  }

  /* ── Outline list (classic fallback): native drag on rows ───── */

  function dropOnRow(target: number) {
    const from = dragIndex.current;
    dragIndex.current = null;
    setDraggingRow(null);
    if (from === null || from === target) return;
    setSections((current) => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  const canvasCallbacks = {
    onSelect: setSelection,
    onDuplicate: handleDuplicate,
    onRemove: handleRemove,
    onMove: handleMove,
    onAddToColumn: handleAddToColumn,
  };

  const activeBlock =
    activeDrag?.kind === "block"
      ? (locateBlock(sections, activeDrag.id)?.section ?? null)
      : null;
  const activePaletteMeta =
    activeDrag?.kind === "palette" ? BLOCK_META[activeDrag.type] : null;
  const ActivePaletteIcon = activePaletteMeta?.icon;

  return (
    <div>
      <input type="hidden" name="sections_json" value={JSON.stringify(sections)} />

      {/* ── Top bar: identity, status, publish, save ─────────────── */}
      <div className={styles.topbar}>
        {sitePages.length >= 1 && (
          <label className={styles.topbarField}>
            <span className={styles.topbarLabel}>Page on this site</span>
            <select
              className={ui.select}
              value={pageId}
              onChange={(event) => {
                if (event.target.value !== pageId) {
                  router.push(`/control/pages/${event.target.value}`);
                }
              }}
              aria-label="Switch to another page on this site"
            >
              {sitePages.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                  {entry.is_published ? "" : " (draft)"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.topbarField}>
          <span className={styles.topbarLabel}>Page title *</span>
          <input
            className={ui.input}
            name="title"
            defaultValue={pageTitle}
            required
          />
        </label>
        <label className={`${styles.topbarField} ${styles.topbarFieldSlug}`}>
          <span className={styles.topbarLabel}>Slug *</span>
          <input
            className={ui.input}
            name="slug"
            defaultValue={pageSlug}
            required
          />
        </label>
        <div className={styles.topbarActions}>
          {isLive ? (
            <span className={`${ui.badge} ${ui.badgeGreen}`}>Live</span>
          ) : published ? (
            <span className={`${ui.badge} ${ui.badgeAmber}`}>
              Published (site is draft)
            </span>
          ) : (
            <span className={ui.badge}>Draft</span>
          )}
          {isLive && (
            <a
              className={ui.mono}
              href={`/p/${pageSlug}`}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 12.5 }}
            >
              /p/{pageSlug} ↗
            </a>
          )}
          <label className={ui.checkbox}>
            <input
              type="checkbox"
              name="is_published"
              checked={published}
              onChange={(event) => setPublished(event.target.checked)}
            />
            Published
          </label>
          <SaveButton />
        </div>
      </div>

      <div className={styles.noteStrip}>
        <span className={styles.noteItem}>
          Drag blocks on the canvas to reorder — drag elements from the
          Elements panel to add them, or use the Outline list.
        </span>
        <span className={styles.noteItem}>
          A/B testing <SoonBadge />
        </span>
        <span className={styles.noteItem}>
          Custom domain <SoonBadge />
        </span>
        <span className={styles.noteItem}>
          SEO &amp; page settings <SoonBadge />
        </span>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={rectIntersection}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <div className={styles.grid}>
          {/* ── LEFT: Elements palette / Outline ─────────────────── */}
          <section className={styles.zone} aria-label="Elements and outline">
            <div className={styles.zoneHead}>
              <div className={styles.leftTabs} role="tablist" aria-label="Builder panels">
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === "elements"}
                  className={`${styles.tabBtn} ${leftTab === "elements" ? styles.tabBtnActive : ""}`}
                  onClick={() => setLeftTab("elements")}
                >
                  Elements
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === "outline"}
                  className={`${styles.tabBtn} ${leftTab === "outline" ? styles.tabBtnActive : ""}`}
                  onClick={() => setLeftTab("outline")}
                >
                  Outline
                </button>
              </div>
              <span style={{ marginLeft: "auto" }} />
              {leftTab === "outline" && (
                <button
                  type="button"
                  className={`${ui.btnPrimary} ${ui.btnSmall}`}
                  onClick={() => setLeftTab("elements")}
                >
                  <Plus size={14} aria-hidden />
                  &nbsp;Add
                </button>
              )}
            </div>

            {leftTab === "elements" ? (
              <div className={styles.zoneBody}>
                {insertTarget && insertTarget !== ROOT_CONTAINER && (
                  <div className={styles.insertHint}>
                    <span style={{ flex: 1 }}>
                      Adding into a column — pick an element below.
                      Columns can&apos;t be nested.
                    </span>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label="Cancel adding into the column"
                      onClick={() => setInsertTarget(null)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
                <p className={ui.cellMuted} style={{ margin: "0 0 10px" }}>
                  Drag an element onto the canvas, or click to add it
                  {insertTarget && insertTarget !== ROOT_CONTAINER
                    ? " into the column."
                    : " to the page."}
                </p>
                <div className={styles.paletteList}>
                  {SECTION_TYPES.map((type) => (
                    <PaletteItem
                      key={type.value}
                      type={type.value}
                      disabled={
                        type.value === "columns" &&
                        insertTarget !== null &&
                        insertTarget !== ROOT_CONTAINER
                      }
                      suppressClickRef={suppressPaletteClick}
                      onAdd={handlePaletteAdd}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div
                className={styles.zoneBody}
                style={{ display: "flex", flexDirection: "column", gap: 4 }}
              >
                {sections.length === 0 && (
                  <p className={ui.cellMuted} style={{ margin: 0 }}>
                    No sections yet — add a hero to get started.
                  </p>
                )}
                {sections.map((section, index) => {
                  const meta = BLOCK_META[section.type];
                  const Icon = meta.icon;
                  const label = blockLabel(section.type);
                  const isSelected =
                    selection?.id === section.id && !selection.parentId;
                  const children =
                    section.type === "columns"
                      ? propColumns(section.props)
                      : null;
                  return (
                    <div key={section.id}>
                      <div
                        draggable
                        onDragStart={() => {
                          dragIndex.current = index;
                          setDraggingRow(index);
                        }}
                        onDragEnd={() => {
                          dragIndex.current = null;
                          setDraggingRow(null);
                        }}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={() => dropOnRow(index)}
                        className={`${styles.listRow} ${
                          isSelected ? styles.listRowSelected : ""
                        } ${draggingRow === index ? styles.listRowDragging : ""}`}
                        onClick={() =>
                          setSelection({ id: section.id, parentId: null })
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelection({ id: section.id, parentId: null });
                          }
                        }}
                        aria-pressed={isSelected}
                      >
                        <span className={styles.dragHandle} aria-hidden>
                          <GripVertical size={15} />
                        </span>
                        <Icon size={16} aria-hidden style={{ flexShrink: 0 }} />
                        <span className={styles.listRowLabel}>{label}</span>
                        <span className={styles.listRowBtns}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${label} up`}
                            disabled={index === 0}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleMove(section.id, -1);
                            }}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Move ${label} down`}
                            disabled={index === sections.length - 1}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleMove(section.id, 1);
                            }}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={`Remove ${label}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleRemove(section.id);
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </span>
                      </div>

                      {children?.map((cell, columnIndex) =>
                        cell.map((child) => {
                          const childMeta = BLOCK_META[child.type];
                          const ChildIcon = childMeta.icon;
                          const childLabel = blockLabel(child.type);
                          const childSelected =
                            selection?.id === child.id &&
                            selection.parentId === section.id;
                          return (
                            <div
                              key={child.id}
                              className={`${styles.listRow} ${styles.outlineChildRow} ${
                                childSelected ? styles.listRowSelected : ""
                              }`}
                              onClick={() =>
                                setSelection({
                                  id: child.id,
                                  parentId: section.id,
                                })
                              }
                              role="button"
                              tabIndex={0}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  setSelection({
                                    id: child.id,
                                    parentId: section.id,
                                  });
                                }
                              }}
                              aria-pressed={childSelected}
                            >
                              <ChildIcon
                                size={15}
                                aria-hidden
                                style={{ flexShrink: 0 }}
                              />
                              <span className={styles.listRowLabel}>
                                {childLabel}
                                <span className={ui.cellMuted}>
                                  {" "}
                                  · column {columnIndex + 1}
                                </span>
                              </span>
                              <span className={styles.listRowBtns}>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  aria-label={`Move ${childLabel} up`}
                                  disabled={
                                    cell.findIndex((c) => c.id === child.id) === 0
                                  }
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleMove(child.id, -1);
                                  }}
                                >
                                  <ArrowUp size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  aria-label={`Move ${childLabel} down`}
                                  disabled={
                                    cell.findIndex((c) => c.id === child.id) ===
                                    cell.length - 1
                                  }
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleMove(child.id, 1);
                                  }}
                                >
                                  <ArrowDown size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconBtn}
                                  aria-label={`Remove ${childLabel}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleRemove(child.id);
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── CENTER: drag & drop canvas ───────────────────────── */}
          <section className={styles.zone} aria-label="Canvas">
            <div className={styles.zoneHead}>
              Canvas
              <span className={styles.deviceToggle}>
                <button
                  type="button"
                  className={`${styles.deviceBtn} ${device === "desktop" ? styles.deviceBtnActive : ""}`}
                  onClick={() => setDevice("desktop")}
                >
                  <Monitor size={14} aria-hidden /> Desktop
                </button>
                <button
                  type="button"
                  className={`${styles.deviceBtn} ${device === "mobile" ? styles.deviceBtnActive : ""}`}
                  onClick={() => setDevice("mobile")}
                >
                  <Smartphone size={14} aria-hidden /> Mobile
                </button>
              </span>
            </div>
            <div className={styles.previewScroll}>
              <BuilderCanvas
                sections={sections}
                siteName={siteName}
                accent={siteAccent}
                device={device}
                selection={selection}
                callbacks={canvasCallbacks}
              />
            </div>
          </section>

          {/* ── RIGHT: settings for the selected block ───────────── */}
          <section className={`${styles.zone} ${styles.zoneSettings}`} aria-label="Block settings">
            <div className={styles.zoneHead}>
              {selectedSection
                ? `${blockLabel(selectedSection.type)} settings${
                    selectedLocated?.parent ? " · in Columns" : ""
                  }`
                : "Block settings"}
            </div>
            <div className={styles.zoneBody}>
              {selectedSection ? (
                <>
                  <SectionFields
                    section={selectedSection}
                    forms={forms ?? []}
                    formsLoading={forms === null}
                    onProps={(patch) =>
                      setSections((current) =>
                        patchBlockProps(current, selectedSection.id, patch)
                      )
                    }
                    onItems={(items) =>
                      setSections((current) =>
                        patchBlockItems(current, selectedSection.id, items)
                      )
                    }
                  />
                  <hr className={ui.divider} />
                  <div className={ui.toolbar}>
                    <button
                      type="button"
                      className={`${ui.btnGhost} ${ui.btnSmall}`}
                      onClick={() => handleDuplicate(selectedSection.id)}
                    >
                      Duplicate block
                    </button>
                    <button
                      type="button"
                      className={`${ui.btnDanger} ${ui.btnSmall}`}
                      onClick={() => handleRemove(selectedSection.id)}
                    >
                      Remove this block
                    </button>
                  </div>
                </>
              ) : (
                <p className={ui.cellMuted} style={{ margin: 0 }}>
                  Click a block on the canvas to edit its settings here.
                </p>
              )}
            </div>
          </section>
        </div>

        <DragOverlay dropAnimation={null}>
          {activeDrag?.kind === "block" && activeBlock ? (
            <BlockDragPreview section={activeBlock} accent={siteAccent} />
          ) : activeDrag?.kind === "palette" && ActivePaletteIcon ? (
            <span className={styles.dragChip}>
              <ActivePaletteIcon size={16} aria-hidden />
              {blockLabel(activeDrag.type)}
            </span>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
