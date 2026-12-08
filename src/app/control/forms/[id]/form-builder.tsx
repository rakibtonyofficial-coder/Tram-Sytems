"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  CircleDot,
  Copy,
  GripVertical,
  Hash,
  Heading2,
  Link2,
  ListChecks,
  Mail,
  Phone,
  Pilcrow,
  Plus,
  ShieldCheck,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  FORM_FIELD_TYPES,
  fieldHasOptions,
  fieldHasPlaceholder,
  formFieldTypeLabel,
  groupFormFieldRows,
  isDisplayOnlyField,
  slugifyFieldKey,
  type FormField,
  type FormFieldType,
  type FormSettings,
} from "@/types/control/forms";
import ui from "../../ui/ui.module.css";
import frame from "../../pages/builder.module.css";
import pub from "../../../f/[id]/form.module.css";
import styles from "./form-builder.module.css";

/** A form field plus the stable client-only id the drag & drop
 *  layer needs (field keys derive from labels and change as the
 *  label is edited, so they cannot identify a field mid-edit).
 *  The uid is stripped before the fields are serialised for save. */
type BuilderField = FormField & { uid: string };

const CANVAS_ROOT = "form-canvas-root";

type FieldMeta = { icon: typeof Type; blurb: string };

const FIELD_META: Record<FormFieldType, FieldMeta> = {
  text: { icon: Type, blurb: "A single-line answer." },
  email: { icon: Mail, blurb: "Feeds the CRM contact match." },
  phone: { icon: Phone, blurb: "A phone number for the contact." },
  textarea: { icon: AlignLeft, blurb: "Room for a longer answer." },
  number: { icon: Hash, blurb: "Numbers only." },
  select: { icon: ChevronDown, blurb: "Pick one from a dropdown list." },
  radio: { icon: CircleDot, blurb: "Pick one from visible options." },
  checkboxes: { icon: ListChecks, blurb: "Tick any that apply." },
  checkbox: { icon: ShieldCheck, blurb: "One consent tick-box, your wording." },
  date: { icon: Calendar, blurb: "A calendar date picker." },
  url: { icon: Link2, blurb: "A website address." },
  heading: { icon: Heading2, blurb: "A section heading inside the form." },
  paragraph: { icon: Pilcrow, blurb: "Guidance text — collects nothing." },
};

const PALETTE_GROUPS: { label: string; types: FormFieldType[] }[] = [
  {
    label: "Fields",
    types: [
      "text",
      "email",
      "phone",
      "textarea",
      "number",
      "select",
      "radio",
      "checkboxes",
      "checkbox",
      "date",
      "url",
    ],
  },
  { label: "Content", types: ["heading", "paragraph"] },
];

const DEFAULT_LABELS: Record<FormFieldType, string> = {
  text: "Text field",
  email: "Email",
  phone: "Phone",
  textarea: "Message",
  number: "Number",
  select: "Dropdown",
  radio: "Multiple choice",
  checkboxes: "Checkboxes",
  checkbox: "I agree to be contacted about my enquiry",
  date: "Date",
  url: "Website",
  heading: "Section heading",
  paragraph: "Add your text here.",
};

function uniqueKey(label: string, fields: FormField[]): string {
  const base = slugifyFieldKey(label);
  const used = new Set(fields.map((field) => field.key));
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

function defaultField(type: FormFieldType, fields: FormField[]): FormField {
  const label = DEFAULT_LABELS[type];
  const field: FormField = {
    key: uniqueKey(label, fields),
    label,
    type,
    required: false,
  };
  if (fieldHasOptions(type)) {
    field.options = ["Option 1", "Option 2"];
  }
  return field;
}

/** The field rendered as the real public form renders it, but
 *  inert: inputs are disabled and nameless, so nothing here can
 *  be typed into or leak into the builder's own save form. */
function PreviewField({ field }: { field: FormField }) {
  if (field.type === "heading") {
    return <h3 className={pub.formHeading}>{field.label}</h3>;
  }
  if (field.type === "paragraph") {
    return <p className={pub.formParagraph}>{field.label}</p>;
  }
  if (field.type === "checkbox") {
    return (
      <div>
        <label className={pub.choice}>
          <input type="checkbox" disabled />
          <span>
            {field.label}
            {field.required ? " *" : ""}
          </span>
        </label>
        {field.helpText ? (
          <small className={pub.helpText}>{field.helpText}</small>
        ) : null}
      </div>
    );
  }
  if (field.type === "radio" || field.type === "checkboxes") {
    return (
      <div className={pub.field} role="group" aria-label={field.label}>
        <span>
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <div className={pub.choiceList}>
          {(field.options ?? []).map((option) => (
            <label key={option} className={pub.choice}>
              <input
                type={field.type === "radio" ? "radio" : "checkbox"}
                disabled
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
        {field.helpText ? (
          <small className={pub.helpText}>{field.helpText}</small>
        ) : null}
      </div>
    );
  }

  let control: ReactNode;
  if (field.type === "textarea") {
    control = (
      <textarea
        className={pub.textarea}
        rows={4}
        disabled
        placeholder={field.placeholder || undefined}
      />
    );
  } else if (field.type === "select") {
    control = (
      <select className={pub.input} disabled defaultValue="">
        <option value="" disabled>
          {field.placeholder || "Choose…"}
        </option>
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <input
        type={
          field.type === "email"
            ? "email"
            : field.type === "number"
              ? "number"
              : field.type === "phone"
                ? "tel"
                : field.type === "date"
                  ? "date"
                  : field.type === "url"
                    ? "url"
                    : "text"
        }
        className={pub.input}
        disabled
        placeholder={field.placeholder || undefined}
      />
    );
  }

  return (
    <label className={pub.field}>
      <span>
        {field.label}
        {field.required ? " *" : ""}
      </span>
      {control}
      {field.helpText ? (
        <small className={pub.helpText}>{field.helpText}</small>
      ) : null}
    </label>
  );
}

/** One palette entry: drag it onto the canvas, or click to append. */
function PaletteItem({
  type,
  suppressClickRef,
  onAdd,
}: {
  type: FormFieldType;
  suppressClickRef: { current: boolean };
  onAdd: (type: FormFieldType) => void;
}) {
  const meta = FIELD_META[type];
  const Icon = meta.icon;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
    data: { paletteType: type },
  });

  return (
    <button
      type="button"
      ref={setNodeRef}
      className={styles.paletteCard}
      style={{ opacity: isDragging ? 0.45 : undefined }}
      {...listeners}
      {...attributes}
      onClick={() => {
        // A completed palette drag also fires a click on release
        // in some browsers — swallow exactly that one.
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        onAdd(type);
      }}
    >
      <Icon size={17} aria-hidden style={{ flexShrink: 0 }} />
      <span className={styles.paletteCardText}>
        <span className={styles.paletteCardLabel}>
          {formFieldTypeLabel(type)}
        </span>
        <span className={styles.paletteCardBlurb}>{meta.blurb}</span>
      </span>
      <GripVertical size={14} aria-hidden style={{ flexShrink: 0, opacity: 0.5 }} />
    </button>
  );
}

/** One field on the canvas: selection frame + floating toolbar +
 *  the field rendered with the real public form styles. */
function CanvasField({
  field,
  selected,
  isFirst,
  isLast,
  onSelect,
  onMove,
  onDuplicate,
  onRemove,
}: {
  field: BuilderField;
  selected: boolean;
  isFirst: boolean;
  isLast: boolean;
  onSelect: (uid: string) => void;
  onMove: (uid: string, direction: -1 | 1) => void;
  onDuplicate: (uid: string) => void;
  onRemove: (uid: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.uid });

  const label = formFieldTypeLabel(field.type);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${frame.canvasFrame} ${selected ? frame.canvasFrameSelected : ""} ${
        isDragging ? frame.canvasFrameDragging : ""
      }`}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(field.uid);
      }}
      data-field-uid={field.uid}
    >
      <div
        className={frame.canvasToolbar}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={`${frame.canvasToolBtn} ${frame.canvasDragHandle}`}
          aria-label={`Drag to move ${label}`}
          title="Drag to move"
          {...listeners}
          {...attributes}
        >
          <GripVertical size={14} />
        </button>
        <span className={frame.canvasToolLabel}>{label}</span>
        <button
          type="button"
          className={frame.canvasToolBtn}
          aria-label={`Move ${label} up`}
          title="Move up"
          disabled={isFirst}
          onClick={() => onMove(field.uid, -1)}
        >
          <ArrowUp size={14} />
        </button>
        <button
          type="button"
          className={frame.canvasToolBtn}
          aria-label={`Move ${label} down`}
          title="Move down"
          disabled={isLast}
          onClick={() => onMove(field.uid, 1)}
        >
          <ArrowDown size={14} />
        </button>
        <button
          type="button"
          className={frame.canvasToolBtn}
          aria-label={`Duplicate ${label}`}
          title="Duplicate"
          onClick={() => onDuplicate(field.uid)}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          className={frame.canvasToolBtn}
          aria-label={`Delete ${label}`}
          title="Delete"
          onClick={() => onRemove(field.uid)}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className={frame.canvasLeaf}>
        <PreviewField field={field} />
      </div>
    </div>
  );
}

type ActiveDrag =
  | { kind: "field"; uid: string }
  | { kind: "palette"; type: FormFieldType }
  | null;

export default function FormBuilder({
  initialFields,
  initialName,
  initialDescription,
  initialIsActive,
  initialSettings,
}: {
  initialFields: FormField[];
  initialName: string;
  initialDescription: string;
  initialIsActive: boolean;
  initialSettings: FormSettings;
}) {
  const [fields, setFields] = useState<BuilderField[]>(() =>
    initialFields.map((field, index) => ({ ...field, uid: `f${index}` }))
  );
  const nextUid = useRef(initialFields.length);
  const [selectedUid, setSelectedUid] = useState<string | null>(
    initialFields.length > 0 ? "f0" : null
  );
  const [rightTab, setRightTab] = useState<"field" | "form">("field");
  const [activeDrag, setActiveDrag] = useState<ActiveDrag>(null);

  // Form-level settings live here (the Form tab edits them); the
  // inputs carry the names updateForm reads, and the canvas
  // preview reflects them live.
  const [formName, setFormName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [submitLabel, setSubmitLabel] = useState(
    initialSettings.submit_label ?? ""
  );
  const [successMessage, setSuccessMessage] = useState(
    initialSettings.success_message ?? ""
  );
  const [redirectUrl, setRedirectUrl] = useState(
    initialSettings.redirect_url ?? ""
  );
  const [createContact, setCreateContact] = useState(
    initialSettings.create_contact === true
  );
  const [isActive, setIsActive] = useState(initialIsActive);

  // Mirror of the latest field list for the drag handlers: drops
  // resolve against this (and the drag-start snapshot), never
  // against a render closure that may lag the live drag.
  const fieldsRef = useRef(fields);
  useEffect(() => {
    fieldsRef.current = fields;
  }, [fields]);
  const dragSnapshot = useRef<BuilderField[] | null>(null);
  const suppressPaletteClick = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const selected = fields.find((field) => field.uid === selectedUid) ?? null;
  const { setNodeRef: setCanvasRef, isOver: canvasOver } = useDroppable({
    id: CANVAS_ROOT,
  });

  /* ── Field operations ─────────────────────────────────────── */

  function addField(type: FormFieldType, index?: number) {
    const created: BuilderField = {
      ...defaultField(type, fieldsRef.current),
      uid: `f${nextUid.current++}`,
    };
    setFields((current) => {
      const next = [...current];
      const at =
        index === undefined
          ? next.length
          : Math.max(0, Math.min(index, next.length));
      next.splice(at, 0, created);
      return next;
    });
    setSelectedUid(created.uid);
    setRightTab("field");
    return created;
  }

  function updateField(uid: string, patch: Partial<FormField>) {
    setFields((current) =>
      current.map((field) => {
        if (field.uid !== uid) return field;
        const next: BuilderField = { ...field, ...patch };
        if (patch.label !== undefined) {
          // Re-derive the key from the label, keeping it unique —
          // the same rule the classic builder and the server use.
          const others = current.filter((entry) => entry.uid !== uid);
          next.key = uniqueKey(patch.label, others);
        }
        if (patch.type !== undefined) {
          if (fieldHasOptions(patch.type) && !next.options?.length) {
            next.options = ["Option 1", "Option 2"];
          }
          if (isDisplayOnlyField(next)) {
            next.required = false;
          }
        }
        return next;
      })
    );
  }

  function removeField(uid: string) {
    const current = fieldsRef.current;
    const index = current.findIndex((field) => field.uid === uid);
    if (index < 0) return;
    const next = current.filter((field) => field.uid !== uid);
    if (selectedUid === uid) {
      const neighbour = next[Math.min(index, next.length - 1)] ?? null;
      setSelectedUid(neighbour?.uid ?? null);
    }
    setFields(next);
  }

  function duplicateField(uid: string) {
    const source = fieldsRef.current.find((field) => field.uid === uid);
    if (!source) return;
    const clone: BuilderField = {
      ...source,
      options: source.options ? [...source.options] : undefined,
      key: uniqueKey(source.label, fieldsRef.current),
      uid: `f${nextUid.current++}`,
    };
    setFields((current) => {
      const index = current.findIndex((field) => field.uid === uid);
      const next = [...current];
      next.splice(index + 1, 0, clone);
      return next;
    });
    setSelectedUid(clone.uid);
    setRightTab("field");
  }

  function moveField(uid: string, direction: -1 | 1) {
    setFields((current) => {
      const index = current.findIndex((field) => field.uid === uid);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      return arrayMove(current, index, target);
    });
  }

  /* ── Drag & drop ──────────────────────────────────────────────
     Same fixed pattern as the page builder: the field list is
     NEVER mutated while a drag is in flight (no onDragOver);
     the DragOverlay carries the visual and the drop resolves
     exactly once in onDragEnd against the drag-start snapshot. */

  function onDragStart(event: DragStartEvent) {
    try {
      const paletteType = event.active.data.current?.paletteType as
        | FormFieldType
        | undefined;
      if (paletteType) {
        setActiveDrag({ kind: "palette", type: paletteType });
        return;
      }
      dragSnapshot.current = fieldsRef.current;
      setActiveDrag({ kind: "field", uid: String(event.active.id) });
    } catch {
      setActiveDrag(null);
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const snapshot = dragSnapshot.current;
    dragSnapshot.current = null;
    setActiveDrag(null);

    const paletteType = event.active.data.current?.paletteType as
      | FormFieldType
      | undefined;

    if (paletteType) {
      // Any completed palette drag is followed by a synthetic
      // click on the palette button — swallow exactly that one.
      suppressPaletteClick.current = true;
      if (!event.over) return;
      try {
        const overId = String(event.over.id);
        if (overId === CANVAS_ROOT) {
          addField(paletteType);
          return;
        }
        const base = fieldsRef.current;
        const overIndex = base.findIndex((field) => field.uid === overId);
        if (overIndex < 0) return;
        let index = overIndex;
        // Pointer drops land after the hovered field when the
        // pointer is in its lower half; keyboard drops land on it.
        if (!(event.activatorEvent instanceof KeyboardEvent)) {
          const translated = event.active.rect.current.translated;
          if (
            translated &&
            translated.top + translated.height / 2 >
              event.over.rect.top + event.over.rect.height / 2
          ) {
            index += 1;
          }
        }
        addField(paletteType, index);
      } catch {
        // A failed palette drop adds nothing.
      }
      return;
    }

    const base = snapshot ?? fieldsRef.current;
    try {
      if (!event.over) return;
      const activeId = String(event.active.id);
      const overId = String(event.over.id);
      if (overId === activeId) return;

      const from = base.findIndex((field) => field.uid === activeId);
      if (from < 0) return;

      if (overId === CANVAS_ROOT) {
        if (from === base.length - 1) return;
        setFields(arrayMove(base, from, base.length - 1));
        return;
      }

      const to = base.findIndex((field) => field.uid === overId);
      if (to < 0 || to === from) return;
      setFields(arrayMove(base, from, to));
      setSelectedUid(activeId);
    } catch {
      // A failed drop restores the pre-drag list.
      setFields(base);
    }
  }

  function onDragCancel() {
    if (dragSnapshot.current) setFields(dragSnapshot.current);
    dragSnapshot.current = null;
    setActiveDrag(null);
  }

  /* ── Serialised value for the save action (uid stripped) ──── */

  const fieldsJson = JSON.stringify(fields, (key, value) =>
    key === "uid" ? undefined : value
  );

  const activeField =
    activeDrag?.kind === "field"
      ? (fields.find((field) => field.uid === activeDrag.uid) ?? null)
      : null;
  const activePaletteMeta =
    activeDrag?.kind === "palette" ? FIELD_META[activeDrag.type] : null;
  const ActivePaletteIcon = activePaletteMeta?.icon;

  const rows = groupFormFieldRows(fields);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <input type="hidden" name="fields_json" value={fieldsJson} />
      <div className={styles.grid}>
        {/* ── LEFT: fields palette ─────────────────────────── */}
        <section className={styles.zone} aria-label="Form fields palette">
          <div className={styles.zoneHead}>Fields</div>
          <div className={styles.zoneBody}>
            <p className={ui.cellMuted} style={{ margin: "0 0 10px" }}>
              Drag a field onto the form, or click to add it at the end.
            </p>
            {PALETTE_GROUPS.map((group) => (
              <div key={group.label}>
                <p className={styles.paletteGroupLabel}>{group.label}</p>
                <div className={styles.paletteList}>
                  {group.types.map((type) => (
                    <PaletteItem
                      key={type}
                      type={type}
                      suppressClickRef={suppressPaletteClick}
                      onAdd={(added) => addField(added)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── CENTER: live form canvas ─────────────────────── */}
        <section className={styles.zone} aria-label="Form canvas">
          <div className={styles.zoneHead}>
            Canvas
            <span className={ui.cellMuted} style={{ marginLeft: "auto", textTransform: "none", letterSpacing: 0 }}>
              {fields.length} field{fields.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className={styles.canvasScroll}>
            <SortableContext
              items={fields.map((field) => field.uid)}
              strategy={verticalListSortingStrategy}
            >
              <div
                ref={setCanvasRef}
                className={`${styles.canvasCard} ${canvasOver ? styles.canvasCardOver : ""}`}
              >
                <div className={pub.card}>
                  <p className={pub.kicker}>Form preview</p>
                  <h2 className={pub.title}>{formName || "Untitled form"}</h2>
                  {description ? (
                    <p className={pub.description}>{description}</p>
                  ) : null}

                  {fields.length === 0 ? (
                    <div className={styles.canvasEmpty}>
                      <p className={styles.canvasEmptyTitle}>This form is empty</p>
                      <p className={styles.canvasEmptyText}>
                        Drag fields from the Fields panel onto the form, or
                        click a field to add it here. Name, email and phone
                        fields are what turn a submission into a CRM contact.
                      </p>
                    </div>
                  ) : (
                    <div className={pub.form}>
                      {rows.map((row) => {
                        const paired =
                          row.length > 1 || row[0].width === "half";
                        if (!paired) {
                          const field = row[0] as BuilderField;
                          return (
                            <CanvasField
                              key={field.uid}
                              field={field}
                              selected={selectedUid === field.uid}
                              isFirst={fields[0]?.uid === field.uid}
                              isLast={fields[fields.length - 1]?.uid === field.uid}
                              onSelect={(uid) => {
                                setSelectedUid(uid);
                                setRightTab("field");
                              }}
                              onMove={moveField}
                              onDuplicate={duplicateField}
                              onRemove={removeField}
                            />
                          );
                        }
                        return (
                          <div
                            key={row.map((field) => (field as BuilderField).uid).join("|")}
                            className={pub.row}
                          >
                            {row.map((entry) => {
                              const field = entry as BuilderField;
                              return (
                                <div key={field.uid} className={pub.cell}>
                                  <CanvasField
                                    field={field}
                                    selected={selectedUid === field.uid}
                                    isFirst={fields[0]?.uid === field.uid}
                                    isLast={fields[fields.length - 1]?.uid === field.uid}
                                    onSelect={(uid) => {
                                      setSelectedUid(uid);
                                      setRightTab("field");
                                    }}
                                    onMove={moveField}
                                    onDuplicate={duplicateField}
                                    onRemove={removeField}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className={styles.canvasSubmit}>
                    <button type="button" className={pub.button} disabled>
                      {submitLabel.trim() || "Submit"}
                    </button>
                  </div>
                </div>
              </div>
            </SortableContext>
          </div>
        </section>

        {/* ── RIGHT: Field / Form settings ─────────────────── */}
        <section
          className={`${styles.zone} ${styles.zoneSettings}`}
          aria-label="Settings"
        >
          <div className={styles.zoneHead}>
            <div className={styles.tabs} role="tablist" aria-label="Settings panels">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "field"}
                className={`${styles.tabBtn} ${rightTab === "field" ? styles.tabBtnActive : ""}`}
                onClick={() => setRightTab("field")}
              >
                Field
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === "form"}
                className={`${styles.tabBtn} ${rightTab === "form" ? styles.tabBtnActive : ""}`}
                onClick={() => setRightTab("form")}
              >
                Form
              </button>
            </div>
          </div>
          <div className={styles.zoneBody}>
            {rightTab === "form" ? (
              <div className={styles.settingsStack}>
                <label className={ui.field}>
                  <span className={ui.label}>Form name *</span>
                  <input
                    className={ui.input}
                    name="name"
                    value={formName}
                    onChange={(event) => setFormName(event.target.value)}
                    required
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Description</span>
                  <input
                    className={ui.input}
                    name="description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Submit button text</span>
                  <input
                    className={ui.input}
                    name="submit_label"
                    value={submitLabel}
                    onChange={(event) => setSubmitLabel(event.target.value)}
                    placeholder="Submit"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Success message</span>
                  <input
                    className={ui.input}
                    name="success_message"
                    value={successMessage}
                    onChange={(event) => setSuccessMessage(event.target.value)}
                    placeholder="Thanks — we will be in touch shortly."
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Redirect URL (optional)</span>
                  <input
                    className={ui.input}
                    name="redirect_url"
                    value={redirectUrl}
                    onChange={(event) => setRedirectUrl(event.target.value)}
                    placeholder="https://…"
                  />
                </label>
                <label className={ui.checkbox}>
                  <input
                    type="checkbox"
                    name="create_contact"
                    checked={createContact}
                    onChange={(event) => setCreateContact(event.target.checked)}
                  />
                  Create a CRM contact from each submission (matched by email)
                </label>
                <label className={ui.checkbox}>
                  <input
                    type="checkbox"
                    name="is_active"
                    checked={isActive}
                    onChange={(event) => setIsActive(event.target.checked)}
                  />
                  Form is active (public link accepts submissions)
                </label>
              </div>
            ) : selected ? (
              <FieldSettings
                field={selected}
                onUpdate={(patch) => updateField(selected.uid, patch)}
                onDuplicate={() => duplicateField(selected.uid)}
                onRemove={() => removeField(selected.uid)}
              />
            ) : (
              <p className={ui.cellMuted} style={{ margin: 0 }}>
                Click a field on the canvas to edit its settings here, or add
                one from the Fields panel.
              </p>
            )}
          </div>
        </section>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeDrag?.kind === "field" && activeField ? (
          <span className={styles.dragChip}>
            <GripVertical size={16} aria-hidden />
            {activeField.label || formFieldTypeLabel(activeField.type)}
          </span>
        ) : activeDrag?.kind === "palette" && ActivePaletteIcon ? (
          <span className={styles.dragChip}>
            <ActivePaletteIcon size={16} aria-hidden />
            {formFieldTypeLabel(activeDrag.type)}
          </span>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Settings for the selected field (right zone, Field tab). */
function FieldSettings({
  field,
  onUpdate,
  onDuplicate,
  onRemove,
}: {
  field: BuilderField;
  onUpdate: (patch: Partial<FormField>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const displayOnly = isDisplayOnlyField(field);
  const options = field.options ?? [];

  function setOption(index: number, value: string) {
    onUpdate({
      options: options.map((option, i) => (i === index ? value : option)),
    });
  }

  return (
    <div className={styles.settingsStack}>
      <label className={ui.field}>
        <span className={ui.label}>
          {field.type === "heading"
            ? "Heading text"
            : field.type === "paragraph"
              ? "Paragraph text"
              : field.type === "checkbox"
                ? "Consent statement"
                : "Label"}
        </span>
        {field.type === "paragraph" ? (
          <textarea
            className={ui.textarea}
            rows={4}
            value={field.label}
            onChange={(event) => onUpdate({ label: event.target.value })}
          />
        ) : (
          <input
            className={ui.input}
            value={field.label}
            onChange={(event) => onUpdate({ label: event.target.value })}
          />
        )}
      </label>

      <label className={ui.field}>
        <span className={ui.label}>Field type</span>
        <select
          className={ui.select}
          value={field.type}
          onChange={(event) =>
            onUpdate({ type: event.target.value as FormFieldType })
          }
        >
          {FORM_FIELD_TYPES.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>

      {!displayOnly && fieldHasPlaceholder(field.type) && (
        <label className={ui.field}>
          <span className={ui.label}>Placeholder</span>
          <input
            className={ui.input}
            value={field.placeholder ?? ""}
            onChange={(event) => onUpdate({ placeholder: event.target.value })}
            placeholder="Shown inside the empty field"
          />
        </label>
      )}

      {!displayOnly && (
        <label className={ui.field}>
          <span className={ui.label}>Help text</span>
          <input
            className={ui.input}
            value={field.helpText ?? ""}
            onChange={(event) => onUpdate({ helpText: event.target.value })}
            placeholder="A short hint under the field"
          />
        </label>
      )}

      {fieldHasOptions(field.type) && (
        <div className={ui.field}>
          <span className={ui.label}>Options</span>
          <div className={styles.settingsStack} style={{ gap: 6 }}>
            {options.map((option, index) => (
              <div key={index} className={styles.optionRow}>
                <input
                  className={`${ui.input} ${styles.optionInput}`}
                  value={option}
                  onChange={(event) => setOption(index, event.target.value)}
                  aria-label={`Option ${index + 1}`}
                />
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={`Remove option ${index + 1}`}
                  onClick={() =>
                    onUpdate({
                      options: options.filter((_, i) => i !== index),
                    })
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className={`${ui.btnGhost} ${ui.btnSmall}`}
              onClick={() =>
                onUpdate({ options: [...options, `Option ${options.length + 1}`] })
              }
            >
              <Plus size={13} aria-hidden /> Add option
            </button>
          </div>
        </div>
      )}

      <div className={ui.field}>
        <span className={ui.label}>Width</span>
        <div className={styles.segmented} role="group" aria-label="Field width">
          <button
            type="button"
            className={`${styles.segmentedBtn} ${(field.width ?? "full") === "full" ? styles.segmentedBtnActive : ""}`}
            onClick={() => onUpdate({ width: "full" })}
          >
            Full
          </button>
          <button
            type="button"
            className={`${styles.segmentedBtn} ${field.width === "half" ? styles.segmentedBtnActive : ""}`}
            onClick={() => onUpdate({ width: "half" })}
          >
            Half
          </button>
        </div>
      </div>

      {!displayOnly && (
        <label className={ui.checkbox}>
          <input
            type="checkbox"
            checked={field.required}
            onChange={(event) => onUpdate({ required: event.target.checked })}
          />
          Required
        </label>
      )}

      <span className={`${ui.cellMuted} ${ui.mono}`}>
        key: {field.key} · {field.type}
        {field.required ? " · required" : ""}
      </span>
      <span className={ui.cellMuted}>
        The key is derived from the label and is how answers are stored.
      </span>

      <hr className={ui.divider} />
      <div className={ui.toolbar}>
        <button
          type="button"
          className={`${ui.btnGhost} ${ui.btnSmall}`}
          onClick={onDuplicate}
        >
          Duplicate field
        </button>
        <button
          type="button"
          className={`${ui.btnDanger} ${ui.btnSmall}`}
          onClick={onRemove}
        >
          Remove field
        </button>
      </div>
    </div>
  );
}
