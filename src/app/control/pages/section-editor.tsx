"use client";

import { useState } from "react";
import {
  SECTION_TYPES,
  defaultSection,
  type PageSection,
  type SectionType,
} from "@/types/control/pages";
import styles from "../crm/crm.module.css";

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

  function updateItem(
    sectionIndex: number,
    itemIndex: number,
    key: string,
    value: string
  ) {
    setSections((current) =>
      current.map((section, i) => {
        if (i !== sectionIndex) return section;
        const items = itemsValue(section).map((item, j) =>
          j === itemIndex ? { ...item, [key]: value } : item
        );
        return { ...section, props: { ...section.props, items } };
      })
    );
  }

  function addItem(sectionIndex: number) {
    setSections((current) =>
      current.map((section, i) =>
        i === sectionIndex
          ? {
              ...section,
              props: {
                ...section.props,
                items: [...itemsValue(section), emptyItem(section.type)],
              },
            }
          : section
      )
    );
  }

  function removeItem(sectionIndex: number, itemIndex: number) {
    setSections((current) =>
      current.map((section, i) =>
        i === sectionIndex
          ? {
              ...section,
              props: {
                ...section.props,
                items: itemsValue(section).filter((_, j) => j !== itemIndex),
              },
            }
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
        <p className={styles.muted}>
          No sections yet. Add the first one below — a hero is a good place to start.
        </p>
      ) : (
        <div className={styles.timeline}>
          {sections.map((section, index) => {
            const typeLabel =
              SECTION_TYPES.find((entry) => entry.value === section.type)?.label ??
              section.type;
            const textFields = TEXT_FIELDS[section.type] ?? [];
            const itemFields = ITEM_FIELDS[section.type];
            const items = itemsValue(section);

            return (
              <div key={section.id} className={styles.timelineItem}>
                <div className={styles.toolbar} style={{ marginBottom: 8 }}>
                  <strong>{typeLabel}</strong>
                  <span className={styles.muted}>Section {index + 1}</span>
                  <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={styles.buttonSecondary}
                      onClick={() => moveSection(index, -1)}
                      disabled={index === 0}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.buttonSecondary}
                      onClick={() => moveSection(index, 1)}
                      disabled={index === sections.length - 1}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className={styles.buttonSecondary}
                      onClick={() => removeSection(index)}
                    >
                      Remove
                    </button>
                  </span>
                </div>

                <div className={styles.formGrid}>
                  {textFields.map((field) => (
                    <label key={field.key} className={styles.field}>
                      {field.label}
                      {field.multiline ? (
                        <textarea
                          className={styles.textarea}
                          rows={3}
                          value={textValue(section, field.key)}
                          onChange={(event) =>
                            updateProps(index, { [field.key]: event.target.value })
                          }
                        />
                      ) : (
                        <input
                          className={styles.input}
                          value={textValue(section, field.key)}
                          onChange={(event) =>
                            updateProps(index, { [field.key]: event.target.value })
                          }
                        />
                      )}
                    </label>
                  ))}

                  {section.type === "form" && (
                    <label className={styles.field}>
                      Form to embed
                      <select
                        className={styles.select}
                        value={textValue(section, "form_id")}
                        onChange={(event) =>
                          updateProps(index, { form_id: event.target.value })
                        }
                      >
                        <option value="">Choose a form…</option>
                        {forms.map((form) => (
                          <option key={form.id} value={form.id}>
                            {form.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {itemFields && (
                  <div style={{ marginTop: 10 }}>
                    {items.map((item, itemIndex) => (
                      <div
                        key={itemIndex}
                        style={{
                          borderTop: "1px solid rgba(255,255,255,0.07)",
                          paddingTop: 10,
                          marginTop: 10,
                        }}
                      >
                        <div className={styles.formGrid}>
                          {itemFields.map((field) => (
                            <label key={field.key} className={styles.field}>
                              {field.label}
                              {field.multiline ? (
                                <textarea
                                  className={styles.textarea}
                                  rows={field.key === "features" ? 4 : 2}
                                  value={item[field.key] ?? ""}
                                  onChange={(event) =>
                                    updateItem(
                                      index,
                                      itemIndex,
                                      field.key,
                                      event.target.value
                                    )
                                  }
                                />
                              ) : (
                                <input
                                  className={styles.input}
                                  value={item[field.key] ?? ""}
                                  onChange={(event) =>
                                    updateItem(
                                      index,
                                      itemIndex,
                                      field.key,
                                      event.target.value
                                    )
                                  }
                                />
                              )}
                            </label>
                          ))}
                        </div>
                        <button
                          type="button"
                          className={styles.buttonSecondary}
                          style={{ marginTop: 6 }}
                          onClick={() => removeItem(index, itemIndex)}
                        >
                          Remove item
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className={styles.buttonSecondary}
                      style={{ marginTop: 10 }}
                      onClick={() => addItem(index)}
                    >
                      Add item
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className={styles.toolbar} style={{ marginTop: 14 }}>
        <select
          className={styles.select}
          value={newType}
          onChange={(event) => setNewType(event.target.value as SectionType)}
          aria-label="New section type"
        >
          {SECTION_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <button type="button" className={styles.button} onClick={addSection}>
          Add section
        </button>
      </div>
    </div>
  );
}
