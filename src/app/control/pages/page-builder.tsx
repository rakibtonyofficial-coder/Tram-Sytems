"use client";

import { memo, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  ClipboardList,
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
  type PageSection,
  type SectionType,
} from "@/types/control/pages";
import { SectionFields, type FormOption } from "./section-editor";
import { getFormsInline } from "./inline-actions";
import SectionPreview from "./section-preview";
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
};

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

/**
 * The live preview, memoized on the sections array identity:
 * selection changes, the block picker and the publish toggle no
 * longer re-render the whole section tree — only real section
 * edits (which produce a new array) do.
 */
const BuilderPreview = memo(function BuilderPreview({
  sections,
  siteName,
  accent,
  device,
}: {
  sections: PageSection[];
  siteName: string;
  accent?: string;
  device: "desktop" | "mobile";
}) {
  return (
    <div className={device === "mobile" ? styles.previewDeviceMobile : undefined}>
      <SectionPreview sections={sections} siteName={siteName} accent={accent} />
    </div>
  );
});

/**
 * Builder-style page editor: section list (drag or arrows to
 * reorder) / live preview with the real public renderer / settings
 * for the selected section. It renders INSIDE the page settings form
 * — the hidden sections_json input is what updatePage reads, exactly
 * as the classic stacked editor did.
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
  const [selected, setSelected] = useState<number>(0);
  const [published, setPublished] = useState<boolean>(pagePublished);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const dragIndex = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  // Form options load ON DEMAND: they only matter when a form
  // block's settings are open, so they stay out of the builder's
  // first server load entirely. null = not fetched yet; the first
  // selection of a form block (existing or just added from the
  // picker — both change the selected section) fetches the list
  // once via getFormsInline.
  const [forms, setForms] = useState<FormOption[] | null>(null);
  const formsRequested = useRef(false);

  const selectedSection =
    sections.length > 0
      ? sections[Math.min(selected, sections.length - 1)]
      : null;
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

  function addSection(type: SectionType) {
    setSections((current) => {
      const next = [...current, defaultSection(type)];
      setSelected(next.length - 1);
      return next;
    });
    setPickerOpen(false);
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

  function updateItems(
    index: number,
    items: Record<string, string>[]
  ) {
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
    setSelected((current) => Math.max(0, Math.min(current, sections.length - 2)));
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
    setSelected(index + direction);
  }

  function dropOn(target: number) {
    const from = dragIndex.current;
    dragIndex.current = null;
    setDragging(null);
    if (from === null || from === target) return;
    setSections((current) => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setSelected(target);
  }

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
          Reorder sections from the list — drag a row or use the arrows.
        </span>
        <span className={styles.noteItem}>
          Drag &amp; drop canvas <SoonBadge />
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

      {/* ── Block picker ─────────────────────────────────────────── */}
      {pickerOpen && (
        <div className={styles.picker} role="group" aria-label="Add a section">
          {SECTION_TYPES.map((type) => {
            const meta = BLOCK_META[type.value];
            const Icon = meta.icon;
            return (
              <button
                key={type.value}
                type="button"
                className={styles.blockCard}
                onClick={() => addSection(type.value)}
              >
                <span className={styles.blockCardTitle}>
                  <Icon size={17} aria-hidden />
                  {type.label}
                </span>
                <span className={styles.blockCardText}>{meta.blurb}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className={styles.grid}>
        {/* ── LEFT: section list ─────────────────────────────────── */}
        <section className={styles.zone} aria-label="Sections">
          <div className={styles.zoneHead}>
            Sections
            <span style={{ marginLeft: "auto" }} />
            <button
              type="button"
              className={`${ui.btnPrimary} ${ui.btnSmall}`}
              onClick={() => setPickerOpen((open) => !open)}
            >
              {pickerOpen ? <X size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
              &nbsp;Add
            </button>
          </div>
          <div className={styles.zoneBody} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {sections.length === 0 && (
              <p className={ui.cellMuted} style={{ margin: 0 }}>
                No sections yet — add a hero to get started.
              </p>
            )}
            {sections.map((section, index) => {
              const meta = BLOCK_META[section.type];
              const Icon = meta.icon;
              const label =
                SECTION_TYPES.find((entry) => entry.value === section.type)
                  ?.label ?? section.type;
              return (
                <div
                  key={section.id}
                  draggable
                  onDragStart={() => {
                    dragIndex.current = index;
                    setDragging(index);
                  }}
                  onDragEnd={() => {
                    dragIndex.current = null;
                    setDragging(null);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropOn(index)}
                  className={`${styles.listRow} ${
                    index === Math.min(selected, sections.length - 1)
                      ? styles.listRowSelected
                      : ""
                  } ${dragging === index ? styles.listRowDragging : ""}`}
                  onClick={() => setSelected(index)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(index);
                    }
                  }}
                  aria-pressed={index === Math.min(selected, sections.length - 1)}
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
                        moveSection(index, -1);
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
                        moveSection(index, 1);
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
                        removeSection(index);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* ── CENTER: live preview ───────────────────────────────── */}
        <section className={styles.zone} aria-label="Preview">
          <div className={styles.zoneHead}>
            Live preview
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
            <BuilderPreview
              sections={sections}
              siteName={siteName}
              accent={siteAccent}
              device={device}
            />
          </div>
        </section>

        {/* ── RIGHT: settings for the selected section ───────────── */}
        <section className={`${styles.zone} ${styles.zoneSettings}`} aria-label="Section settings">
          <div className={styles.zoneHead}>
            {selectedSection
              ? `${
                  SECTION_TYPES.find(
                    (entry) => entry.value === selectedSection.type
                  )?.label ?? selectedSection.type
                } settings`
              : "Section settings"}
          </div>
          <div className={styles.zoneBody}>
            {selectedSection ? (
              <>
                <SectionFields
                  section={selectedSection}
                  forms={forms ?? []}
                  formsLoading={forms === null}
                  onProps={(patch) =>
                    updateProps(
                      Math.min(selected, sections.length - 1),
                      patch
                    )
                  }
                  onItems={(items) =>
                    updateItems(Math.min(selected, sections.length - 1), items)
                  }
                />
                <hr className={ui.divider} />
                <button
                  type="button"
                  className={`${ui.btnDanger} ${ui.btnSmall}`}
                  onClick={() =>
                    removeSection(Math.min(selected, sections.length - 1))
                  }
                >
                  Remove this section
                </button>
              </>
            ) : (
              <p className={ui.cellMuted} style={{ margin: 0 }}>
                Add a section from the list to edit its settings here.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
