"use client";

import type { CSSProperties } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import {
  SECTION_TYPES,
  columnsLayoutRatios,
  propColumns,
  propGap,
  type PageSection,
} from "@/types/control/pages";
import SectionRenderer from "@/app/p/[slug]/sections";
import publicStyles from "@/app/p/[slug]/page.module.css";
import {
  ROOT_CONTAINER,
  columnContainerId,
  type Selection,
} from "./builder-tree";
import styles from "./builder.module.css";

export type CanvasCallbacks = {
  onSelect: (selection: Selection) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onAddToColumn: (sectionId: string, columnIndex: number) => void;
};

function blockLabel(section: PageSection): string {
  return (
    SECTION_TYPES.find((entry) => entry.value === section.type)?.label ??
    section.type
  );
}

/**
 * One block on the canvas: selection frame + floating toolbar +
 * the block rendered with the real public renderer (in preview
 * mode). Columns blocks render their grid with a drop zone and
 * sortable child frames per cell instead.
 */
function CanvasBlock({
  section,
  parentId,
  selection,
  callbacks,
}: {
  section: PageSection;
  parentId: string | null;
  selection: Selection | null;
  callbacks: CanvasCallbacks;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

  const selected = selection?.id === section.id;
  const label = blockLabel(section);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`${styles.canvasFrame} ${selected ? styles.canvasFrameSelected : ""} ${
        isDragging ? styles.canvasFrameDragging : ""
      }`}
      onClick={(event) => {
        event.stopPropagation();
        callbacks.onSelect({ id: section.id, parentId });
      }}
      data-block-id={section.id}
    >
      <div
        className={styles.canvasToolbar}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={`${styles.canvasToolBtn} ${styles.canvasDragHandle}`}
          aria-label={`Drag to move ${label}`}
          title="Drag to move"
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        <span className={styles.canvasToolLabel}>{label}</span>
        <button
          type="button"
          className={styles.canvasToolBtn}
          aria-label={`Move ${label} up`}
          title="Move up"
          onClick={() => callbacks.onMove(section.id, -1)}
        >
          <ArrowUp size={14} />
        </button>
        <button
          type="button"
          className={styles.canvasToolBtn}
          aria-label={`Move ${label} down`}
          title="Move down"
          onClick={() => callbacks.onMove(section.id, 1)}
        >
          <ArrowDown size={14} />
        </button>
        <button
          type="button"
          className={styles.canvasToolBtn}
          aria-label={`Duplicate ${label}`}
          title="Duplicate"
          onClick={() => callbacks.onDuplicate(section.id)}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          className={styles.canvasToolBtn}
          aria-label={`Delete ${label}`}
          title="Delete"
          onClick={() => callbacks.onRemove(section.id)}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {section.type === "columns" ? (
        <ColumnsCanvas
          section={section}
          selection={selection}
          callbacks={callbacks}
        />
      ) : (
        <div className={styles.canvasLeaf}>
          <SectionRenderer sections={[section]} formsById={{}} preview />
        </div>
      )}
    </div>
  );
}

/** The grid inside a columns block on the canvas: one droppable,
 *  sortable cell per column, mirroring the public renderer's grid. */
function ColumnsCanvas({
  section,
  selection,
  callbacks,
}: {
  section: PageSection;
  selection: Selection | null;
  callbacks: CanvasCallbacks;
}) {
  const ratios = columnsLayoutRatios(section.props.layout);
  const columns = propColumns(section.props, ratios.length);

  return (
    <div className={publicStyles.sectionInner}>
      <div
        className={publicStyles.columnsGrid}
        style={{
          gridTemplateColumns: ratios.map((ratio) => `${ratio}fr`).join(" "),
          gap: propGap(section.props),
        }}
      >
        {columns.map((blocks, columnIndex) => (
          <ColumnCell
            key={columnIndex}
            section={section}
            columnIndex={columnIndex}
            blocks={blocks}
            selection={selection}
            callbacks={callbacks}
          />
        ))}
      </div>
    </div>
  );
}

function ColumnCell({
  section,
  columnIndex,
  blocks,
  selection,
  callbacks,
}: {
  section: PageSection;
  columnIndex: number;
  blocks: PageSection[];
  selection: Selection | null;
  callbacks: CanvasCallbacks;
}) {
  const containerId = columnContainerId(section.id, columnIndex);
  const { setNodeRef, isOver } = useDroppable({ id: containerId });

  return (
    <SortableContext
      id={containerId}
      items={blocks.map((child) => child.id)}
      strategy={verticalListSortingStrategy}
    >
      <div
        ref={setNodeRef}
        className={`${publicStyles.columnsCell} ${styles.canvasCell} ${
          isOver ? styles.canvasCellOver : ""
        }`}
      >
        {blocks.map((child) => (
          <CanvasBlock
            key={child.id}
            section={child}
            parentId={section.id}
            selection={selection}
            callbacks={callbacks}
          />
        ))}
        {blocks.length === 0 && (
          <p className={styles.canvasCellEmpty}>Drop elements here</p>
        )}
        <button
          type="button"
          className={styles.canvasAddBtn}
          onClick={(event) => {
            event.stopPropagation();
            callbacks.onAddToColumn(section.id, columnIndex);
          }}
        >
          <Plus size={13} aria-hidden /> Add element
        </button>
      </div>
    </SortableContext>
  );
}

/**
 * The builder's center canvas: the page rendered with the public
 * shell, every block wrapped in an interactive frame. Lives inside
 * the builder's single DndContext (palette drags land here too).
 */
export default function BuilderCanvas({
  sections,
  siteName,
  accent,
  device,
  selection,
  callbacks,
  emptyTitle = "This page is empty",
}: {
  sections: PageSection[];
  siteName: string;
  accent?: string;
  device: "desktop" | "mobile";
  selection: Selection | null;
  callbacks: CanvasCallbacks;
  /** Heading of the empty-canvas hint (funnel steps say "step"). */
  emptyTitle?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: ROOT_CONTAINER });

  return (
    <div className={device === "mobile" ? styles.previewDeviceMobile : undefined}>
      <SortableContext
        id={ROOT_CONTAINER}
        items={sections.map((section) => section.id)}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setNodeRef}
          className={`${publicStyles.shell} ${styles.canvasShell} ${
            isOver ? styles.canvasShellOver : ""
          }`}
          style={{ "--accent": accent || "#D92D20", minHeight: "auto" } as CSSProperties}
        >
          {siteName && (
            <header className={publicStyles.siteHeader}>{siteName}</header>
          )}
          {sections.length === 0 && (
            <div className={styles.canvasEmpty}>
              <p className={styles.canvasEmptyTitle}>{emptyTitle}</p>
              <p className={styles.canvasEmptyText}>
                Drag elements from the Elements panel onto the canvas, or
                click an element to add it here.
              </p>
            </div>
          )}
          {sections.map((section) => (
            <CanvasBlock
              key={section.id}
              section={section}
              parentId={null}
              selection={selection}
              callbacks={callbacks}
            />
          ))}
        </div>
      </SortableContext>
    </div>
  );
}

/** Floating preview that follows the pointer during a drag. */
export function BlockDragPreview({
  section,
  accent,
}: {
  section: PageSection;
  accent?: string;
}) {
  return (
    <div className={styles.dragPreview}>
      <div
        className={publicStyles.shell}
        style={{ "--accent": accent || "#D92D20", minHeight: "auto" } as CSSProperties}
      >
        {section.type === "columns" ? (
          <div className={publicStyles.sectionInner}>
            <div
              className={publicStyles.columnsGrid}
              style={{
                gridTemplateColumns: columnsLayoutRatios(section.props.layout)
                  .map((ratio) => `${ratio}fr`)
                  .join(" "),
                gap: propGap(section.props),
              }}
            >
              {propColumns(section.props).map((children, index) => (
                <div key={index} className={publicStyles.columnsCell}>
                  <SectionRenderer sections={children} formsById={{}} preview />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <SectionRenderer sections={[section]} formsById={{}} preview />
        )}
      </div>
    </div>
  );
}
