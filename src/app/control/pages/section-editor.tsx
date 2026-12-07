"use client";

import { useState } from "react";
import {
  COLUMNS_LAYOUTS,
  SECTION_TYPES,
  defaultSection,
  propLayout,
  type PageSection,
  type SectionType,
} from "@/types/control/pages";
import ui from "../ui/ui.module.css";

export type FormOption = {
  id: string;
  name: string;
};

type TextFieldSpec = { key: string; label: string; multiline?: boolean };

const TEXT_FIELDS: Partial<Record<SectionType, TextFieldSpec[]>> = {
  hero: [
    { key: "headline", label: "Headline" },
    { key: "subheadline", label: "Subheadline", multiline: true },
    { key: "cta_text", label: "Button text" },
    { key: "cta_url", label: "Button URL" },
  ],
  richtext: [
    { key: "heading", label: "Heading" },
    { key: "body", label: "Body", multiline: true },
  ],
  features: [{ key: "heading", label: "Heading" }],
  testimonials: [{ key: "heading", label: "Heading" }],
  pricing: [{ key: "heading", label: "Heading" }],
  faq: [{ key: "heading", label: "Heading" }],
  cta: [
    { key: "headline", label: "Headline" },
    { key: "button_text", label: "Button text" },
    { key: "button_url", label: "Button URL" },
  ],
  form: [{ key: "heading", label: "Heading" }],
  lead_form: [
    { key: "heading", label: "Heading" },
    { key: "button_label", label: "Button label" },
  ],
};

const ITEM_FIELDS: Partial<Record<SectionType, TextFieldSpec[]>> = {
  features: [
    { key: "title", label: "Title" },
    { key: "text", label: "Text", multiline: true },
  ],
  testimonials: [
    { key: "quote", label: "Quote", multiline: true },
    { key: "name", label: "Name" },
    { key: "role", label: "Role / company" },
  ],
  pricing: [
    { key: "name", label: "Plan name" },
    { key: "price", label: "Price" },
    { key: "features", label: "Features (one per line)", multiline: true },
  ],
  faq: [
    { key: "q", label: "Question" },
    { key: "a", label: "Answer", multiline: true },
  ],
};

type ItemRecord = Record<string, string>;

function textValue(section: PageSection, key: string): string {
  const value = section.props[key];
  return typeof value === "string" ? value : "";
}

function boolValue(section: PageSection, key: string): boolean {
  return section.props[key] === true;
}

function numberValue(section: PageSection, key: string, fallback: number): number {
  const value = section.props[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function itemsValue(section: PageSection): ItemRecord[] {
  const value = section.props.items;
  if (!Array.isArray(value)) return [];
  return value.map((item) =>
    typeof item === "object" && item !== null
      ? (item as ItemRecord)
      : ({} as ItemRecord)
  );
}

function emptyItem(type: SectionType): ItemRecord {
  const item: ItemRecord = {};
  for (const field of ITEM_FIELDS[type] ?? []) {
    item[field.key] = "";
  }
  return item;
}

/**
 * The settings form for ONE section — every field the section type
 * supports, driven entirely through callbacks. Shared by the classic
 * stacked SectionEditor (funnels) and the builder layout (pages), so
 * both surfaces edit identical data.
 */
export function SectionFields({
  section,
  forms,
  formsLoading = false,
  onProps,
  onItems,
}: {
  section: PageSection;
  forms: FormOption[];
  /** True while the form options are still being fetched on
   *  demand (the page builder loads them lazily; the classic
   *  editor always passes a ready list). */
  formsLoading?: boolean;
  onProps: (patch: Record<string, unknown>) => void;
  onItems: (items: ItemRecord[]) => void;
}) {
  const textFields = TEXT_FIELDS[section.type] ?? [];
  const itemFields = ITEM_FIELDS[section.type];
  const items = itemsValue(section);

  function updateItem(itemIndex: number, key: string, value: string) {
    onItems(
      items.map((item, j) => (j === itemIndex ? { ...item, [key]: value } : item))
    );
  }

  return (
    <div>
      <div className={ui.formRow}>
        {textFields.map((field) => (
          <label key={field.key} className={ui.field}>
            <span className={ui.label}>{field.label}</span>
            {field.multiline ? (
              <textarea
                className={ui.textarea}
                rows={3}
                value={textValue(section, field.key)}
                onChange={(event) =>
                  onProps({ [field.key]: event.target.value })
                }
              />
            ) : (
              <input
                className={ui.input}
                value={textValue(section, field.key)}
                onChange={(event) =>
                  onProps({ [field.key]: event.target.value })
                }
              />
            )}
          </label>
        ))}

        {section.type === "columns" && (
          <>
            <label className={ui.field}>
              <span className={ui.label}>Layout</span>
              <select
                className={ui.select}
                value={propLayout(section.props)}
                onChange={(event) => onProps({ layout: event.target.value })}
              >
                {COLUMNS_LAYOUTS.map((layout) => (
                  <option key={layout.value} value={layout.value}>
                    {layout.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Gap between columns</span>
              <select
                className={ui.select}
                value={String(numberValue(section, "gap", 24))}
                onChange={(event) =>
                  onProps({ gap: Number(event.target.value) })
                }
              >
                <option value="0">None</option>
                <option value="12">Small (12px)</option>
                <option value="24">Medium (24px)</option>
                <option value="40">Large (40px)</option>
              </select>
            </label>
            <div className={ui.field}>
              <span className={ui.cellMuted}>
                Add elements into the columns from the canvas or the
                outline — click a block inside a column to edit it.
                Columns cannot be nested inside other columns.
              </span>
            </div>
          </>
        )}

        {section.type === "form" && (
          <label className={ui.field}>
            <span className={ui.label}>Form to embed</span>
            <select
              className={ui.select}
              value={textValue(section, "form_id")}
              onChange={(event) => onProps({ form_id: event.target.value })}
              disabled={formsLoading}
            >
              <option value="">
                {formsLoading ? "Loading forms…" : "Choose a form…"}
              </option>
              {forms.map((form) => (
                <option key={form.id} value={form.id}>
                  {form.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {section.type === "lead_form" && (
          <>
            <label className={ui.field}>
              <span className={ui.label}>Mode</span>
              <select
                className={ui.select}
                value={
                  textValue(section, "mode") === "booking" ? "booking" : "lead"
                }
                onChange={(event) => onProps({ mode: event.target.value })}
              >
                <option value="lead">Lead (enquiry)</option>
                <option value="booking">
                  Booking (adds date + time and a follow-up)
                </option>
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Service options (one per line)</span>
              <textarea
                className={ui.textarea}
                rows={3}
                value={textValue(section, "service_options")}
                onChange={(event) =>
                  onProps({ service_options: event.target.value })
                }
              />
            </label>
            <div className={ui.field}>
              <span className={ui.label}>Collect</span>
              <label className={ui.checkbox}>
                <input
                  type="checkbox"
                  checked={boolValue(section, "collect_phone")}
                  onChange={(event) =>
                    onProps({ collect_phone: event.target.checked })
                  }
                />
                Phone number
              </label>
              <label className={ui.checkbox}>
                <input
                  type="checkbox"
                  checked={boolValue(section, "collect_service")}
                  onChange={(event) =>
                    onProps({ collect_service: event.target.checked })
                  }
                />
                Service interest (uses the options above)
              </label>
              <span className={ui.cellMuted}>
                Submissions land in CRM → Leads automatically, with the source
                set to this page. No form to build or link.
              </span>
            </div>
          </>
        )}
      </div>

      {itemFields && (
        <div>
          {items.map((item, itemIndex) => (
            <div key={itemIndex}>
              <hr className={ui.divider} />
              <div className={ui.formRow}>
                {itemFields.map((field) => (
                  <label key={field.key} className={ui.field}>
                    <span className={ui.label}>{field.label}</span>
                    {field.multiline ? (
                      <textarea
                        className={ui.textarea}
                        rows={field.key === "features" ? 4 : 2}
                        value={item[field.key] ?? ""}
                        onChange={(event) =>
                          updateItem(itemIndex, field.key, event.target.value)
                        }
                      />
                    ) : (
                      <input
                        className={ui.input}
                        value={item[field.key] ?? ""}
                        onChange={(event) =>
                          updateItem(itemIndex, field.key, event.target.value)
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
              <div className={ui.toolbar} style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className={`${ui.btnGhost} ${ui.btnSmall}`}
                  onClick={() =>
                    onItems(items.filter((_, j) => j !== itemIndex))
                  }
                >
                  Remove item
                </button>
              </div>
            </div>
          ))}
          <div className={ui.toolbar} style={{ marginTop: 12 }}>
            <button
              type="button"
              className={`${ui.btnGhost} ${ui.btnSmall}`}
              onClick={() => onItems([...items, emptyItem(section.type)])}
            >
              Add item
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SectionEditor({
  initialSections,
  forms,
  inputName = "sections_json",
}: {
  initialSections: PageSection[];
  forms: FormOption[];
  inputName?: string;
}) {
  const [sections, setSections] = useState<PageSection[]>(initialSections);
  const [newType, setNewType] = useState<SectionType>("hero");

  function addSection() {
    setSections((current) => [...current, defaultSection(newType)]);
  }

  function updateProps(index: number, patch: Record<string, unknown>) {
    setSections((current) =>
      current.map((section, i) =>
        i === index
          ? { ...section, props: { ...section.props, ...patch } }
          : section
      )
    );
  }

  function updateItems(index: number, items: ItemRecord[]) {
    setSections((current) =>
      current.map((section, i) =>
        i === index
          ? { ...section, props: { ...section.props, items } }
          : section
      )
    );
  }

  function removeSection(index: number) {
    setSections((current) => current.filter((_, i) => i !== index));
  }

  function moveSection(index: number, direction: -1 | 1) {
    setSections((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  return (
    <div>
      <input type="hidden" name={inputName} value={JSON.stringify(sections)} />

      {sections.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No sections yet</p>
          <p className={ui.emptyText}>
            Add the first one below — a hero is a good place to start.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {sections.map((section, index) => {
            const typeLabel =
              SECTION_TYPES.find((entry) => entry.value === section.type)
                ?.label ?? section.type;

            return (
              <div key={section.id} className={ui.card}>
                <div className={ui.toolbar} style={{ marginBottom: 14 }}>
                  <p className={ui.cardTitle} style={{ margin: 0 }}>
                    {typeLabel}
                  </p>
                  <span className={ui.cellMuted}>Section {index + 1}</span>
                  <span className={ui.grow} />
                  <button
                    type="button"
                    className={`${ui.btnGhost} ${ui.btnSmall}`}
                    onClick={() => moveSection(index, -1)}
                    disabled={index === 0}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={`${ui.btnGhost} ${ui.btnSmall}`}
                    onClick={() => moveSection(index, 1)}
                    disabled={index === sections.length - 1}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={`${ui.btnGhost} ${ui.btnSmall}`}
                    onClick={() => removeSection(index)}
                  >
                    Remove
                  </button>
                </div>

                <SectionFields
                  section={section}
                  forms={forms}
                  onProps={(patch) => updateProps(index, patch)}
                  onItems={(items) => updateItems(index, items)}
                />
              </div>
            );
          })}
        </div>
      )}

      <div className={ui.toolbar} style={{ marginTop: 16 }}>
        <select
          className={ui.select}
          value={newType}
          onChange={(event) => setNewType(event.target.value as SectionType)}
          aria-label="New section type"
        >
          {SECTION_TYPES.filter((type) => type.value !== "columns").map(
            (type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            )
          )}
        </select>
        <button type="button" className={ui.btnPrimary} onClick={addSection}>
          Add section
        </button>
      </div>
    </div>
  );
}
