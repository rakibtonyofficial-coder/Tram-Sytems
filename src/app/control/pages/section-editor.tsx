"use client";

import {
  COLUMNS_LAYOUTS,
  IMAGE_WIDTHS,
  propAlign,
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
  image: [
    { key: "src", label: "Image URL" },
    { key: "alt", label: "Alt text" },
    { key: "href", label: "Link URL (optional)" },
  ],
  video: [{ key: "url", label: "Video URL" }],
  button: [
    { key: "label", label: "Button label" },
    { key: "href", label: "Link URL" },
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
 * supports, driven entirely through callbacks. Shared by the page
 * builder and the funnel step editor (both render the shared
 * BuilderShell), so every surface edits identical data.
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

        {section.type === "image" && (
          <>
            <label className={ui.field}>
              <span className={ui.label}>Alignment</span>
              <select
                className={ui.select}
                value={propAlign(section.props)}
                onChange={(event) => onProps({ align: event.target.value })}
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Width</span>
              <select
                className={ui.select}
                value={textValue(section, "width") || "full"}
                onChange={(event) => onProps({ width: event.target.value })}
              >
                {IMAGE_WIDTHS.map((width) => (
                  <option key={width.value} value={width.value}>
                    {width.label}
                  </option>
                ))}
              </select>
            </label>
            <div className={ui.field}>
              <span className={ui.label}>Corners</span>
              <label className={ui.checkbox}>
                <input
                  type="checkbox"
                  checked={section.props.rounded !== false}
                  onChange={(event) =>
                    onProps({ rounded: event.target.checked })
                  }
                />
                Rounded corners
              </label>
              <span className={ui.cellMuted}>
                Paste an image URL (https://…). Image uploads aren&apos;t
                available yet — the image must already be hosted
                somewhere.
              </span>
            </div>
          </>
        )}

        {section.type === "video" && (
          <div className={ui.field}>
            <span className={ui.cellMuted}>
              Paste a YouTube or Vimeo link, or a direct .mp4 / .webm
              file URL. It plays in a 16:9 frame.
            </span>
          </div>
        )}

        {section.type === "button" && (
          <>
            <label className={ui.field}>
              <span className={ui.label}>Style</span>
              <select
                className={ui.select}
                value={
                  textValue(section, "variant") === "outline"
                    ? "outline"
                    : "primary"
                }
                onChange={(event) => onProps({ variant: event.target.value })}
              >
                <option value="primary">Primary (filled)</option>
                <option value="outline">Outline</option>
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Alignment</span>
              <select
                className={ui.select}
                value={propAlign(section.props)}
                onChange={(event) => onProps({ align: event.target.value })}
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
            <div className={ui.field}>
              <span className={ui.label}>Link behaviour</span>
              <label className={ui.checkbox}>
                <input
                  type="checkbox"
                  checked={boolValue(section, "newTab")}
                  onChange={(event) =>
                    onProps({ newTab: event.target.checked })
                  }
                />
                Open in a new tab
              </label>
            </div>
          </>
        )}

        {section.type === "divider" && (
          <>
            <label className={ui.field}>
              <span className={ui.label}>Line style</span>
              <select
                className={ui.select}
                value={textValue(section, "style") || "solid"}
                onChange={(event) => onProps({ style: event.target.value })}
              >
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Spacing</span>
              <select
                className={ui.select}
                value={textValue(section, "spacing") || "medium"}
                onChange={(event) => onProps({ spacing: event.target.value })}
              >
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
          </>
        )}

        {section.type === "spacer" && (
          <label className={ui.field}>
            <span className={ui.label}>Height (px)</span>
            <input
              className={ui.input}
              type="number"
              min={8}
              max={200}
              step={4}
              value={numberValue(section, "height", 40)}
              onChange={(event) => {
                const parsed = parseInt(event.target.value, 10);
                onProps({
                  height: Number.isFinite(parsed) ? parsed : 40,
                });
              }}
            />
            <span className={ui.cellMuted}>
              Between 8 and 200 px of empty vertical space.
            </span>
          </label>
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

