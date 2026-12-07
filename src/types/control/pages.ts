export type SectionType =
  | "hero"
  | "richtext"
  | "features"
  | "testimonials"
  | "pricing"
  | "faq"
  | "cta"
  | "form"
  | "lead_form"
  | "columns";

/** Props are stored as free-form JSON; the shapes below are the contract
 *  the editor writes and the public renderers read.
 *  - hero:         {headline, subheadline, cta_text, cta_url}
 *  - richtext:     {heading, body}
 *  - features:     {heading, items: [{title, text}]}
 *  - testimonials: {heading, items: [{quote, name, role}]}
 *  - pricing:      {heading, items: [{name, price, features}]} (features is newline-separated text)
 *  - faq:          {heading, items: [{q, a}]}
 *  - cta:          {headline, button_text, button_url}
 *  - form:         {heading, form_id}
 *  - lead_form:    {heading, button_label, mode: "lead" | "booking",
 *                   collect_phone: boolean, collect_service: boolean,
 *                   service_options: newline-separated string}
 *                   Native capture block (no Forms module needed): a public
 *                   submission creates a CRM lead directly via the
 *                   submit_page_lead / submit_funnel_lead RPCs.
 *  - columns:      {layout: ColumnsLayout, gap: number (px),
 *                   columns: PageSection[][]} — a layout container whose
 *                   cells hold child blocks. ONE nesting level only:
 *                   children may be any type EXCEPT "columns" (the
 *                   builder enforces this; the public renderer guards
 *                   on depth and never renders a nested columns block).
 */
export type SectionProps = Record<string, unknown>;

export type PageSection = {
  id: string;
  type: SectionType;
  props: SectionProps;
};

export type FeatureItem = { title: string; text: string };
export type TestimonialItem = { quote: string; name: string; role: string };
export type PricingItem = { name: string; price: string; features: string };
export type FaqItem = { q: string; a: string };

export type SiteTheme = {
  primary_color?: string;
};

export type Site = {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  theme: SiteTheme;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SitePage = {
  id: string;
  workspace_id: string;
  site_id: string;
  title: string;
  slug: string;
  sections: PageSection[];
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Funnel = {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  theme: SiteTheme;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type FunnelStep = {
  id: string;
  workspace_id: string;
  funnel_id: string;
  name: string;
  sections: PageSection[];
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicPage = {
  id: string;
  site_name: string;
  theme: SiteTheme;
  title: string;
  sections: PageSection[];
};

export type PublicFunnelStep = {
  id: string;
  name: string;
  sections: PageSection[];
};

export type PublicFunnel = {
  id: string;
  name: string;
  theme: SiteTheme;
  steps: PublicFunnelStep[];
};

export const SECTION_TYPES: { value: SectionType; label: string }[] = [
  { value: "hero", label: "Hero" },
  { value: "richtext", label: "Text block" },
  { value: "features", label: "Features" },
  { value: "testimonials", label: "Testimonials" },
  { value: "pricing", label: "Pricing" },
  { value: "faq", label: "FAQ" },
  { value: "cta", label: "Call to action" },
  { value: "form", label: "Form" },
  { value: "lead_form", label: "Lead form" },
  { value: "columns", label: "Columns" },
];

/** Column layouts for the "columns" container block. The value is
 *  the column count as equal shares ("2" | "3" | "4") or a ratio
 *  pair ("2:1" wide-left, "1:2" wide-right). */
export type ColumnsLayout = "2" | "3" | "4" | "2:1" | "1:2";

export const COLUMNS_LAYOUTS: { value: ColumnsLayout; label: string }[] = [
  { value: "2", label: "2 columns (equal)" },
  { value: "3", label: "3 columns (equal)" },
  { value: "4", label: "4 columns (equal)" },
  { value: "2:1", label: "2 columns (wide left)" },
  { value: "1:2", label: "2 columns (wide right)" },
];

/** Flex shares per column for a layout, e.g. "2:1" → [2, 1]. */
export function columnsLayoutRatios(layout: unknown): number[] {
  switch (layout) {
    case "3":
      return [1, 1, 1];
    case "4":
      return [1, 1, 1, 1];
    case "2:1":
      return [2, 1];
    case "1:2":
      return [1, 2];
    default:
      return [1, 1];
  }
}

/** Read the layout of a columns block defensively. */
export function propLayout(props: SectionProps): ColumnsLayout {
  const value = props.layout;
  return value === "3" ||
    value === "4" ||
    value === "2:1" ||
    value === "1:2" ||
    value === "2"
    ? value
    : "2";
}

/** Read the gap (px) of a columns block defensively. */
export function propGap(props: SectionProps): number {
  const value = props.gap;
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 24;
}

function isStoredSection(value: unknown): value is PageSection {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PageSection).id === "string" &&
    typeof (value as PageSection).type === "string" &&
    typeof (value as PageSection).props === "object" &&
    (value as PageSection).props !== null
  );
}

/**
 * Read a columns block's child columns defensively from stored JSON.
 * Always returns exactly `count` arrays (padding with empty arrays,
 * dropping extras) and strips any nested "columns" children, so the
 * one-nesting-level rule holds even for hand-crafted payloads.
 */
export function propColumns(
  props: SectionProps,
  count?: number
): PageSection[][] {
  const size = count ?? columnsLayoutRatios(props.layout).length;
  const raw = props.columns;
  const stored: unknown[] = Array.isArray(raw) ? raw : [];
  const columns: PageSection[][] = [];
  for (let i = 0; i < size; i += 1) {
    const cell = stored[i];
    columns.push(
      Array.isArray(cell)
        ? cell.filter(
            (child): child is PageSection =>
              isStoredSection(child) && child.type !== "columns"
          )
        : []
    );
  }
  return columns;
}

/** Resize a columns array to `count` cells (pad empty / truncate). */
export function resizeColumns(
  columns: PageSection[][],
  count: number
): PageSection[][] {
  const next = columns.slice(0, count);
  while (next.length < count) next.push([]);
  return next;
}

let sectionCounter = 0;

export function createSectionId(): string {
  sectionCounter += 1;
  return `section-${Date.now().toString(36)}-${sectionCounter}`;
}

export function defaultSection(type: SectionType): PageSection {
  const props: SectionProps =
    type === "hero"
      ? { headline: "", subheadline: "", cta_text: "", cta_url: "" }
      : type === "richtext"
        ? { heading: "", body: "" }
        : type === "features"
          ? { heading: "", items: [{ title: "", text: "" }] as FeatureItem[] }
          : type === "testimonials"
            ? {
                heading: "",
                items: [{ quote: "", name: "", role: "" }] as TestimonialItem[],
              }
            : type === "pricing"
              ? {
                  heading: "",
                  items: [{ name: "", price: "", features: "" }] as PricingItem[],
                }
              : type === "faq"
                ? { heading: "", items: [{ q: "", a: "" }] as FaqItem[] }
                : type === "cta"
                  ? { headline: "", button_text: "", button_url: "" }
                  : type === "lead_form"
                    ? {
                        heading: "Get in touch",
                        button_label: "Send request",
                        mode: "lead",
                        collect_phone: true,
                        collect_service: false,
                        service_options: "",
                      }
                    : type === "columns"
                      ? {
                          layout: "2",
                          gap: 24,
                          columns: [[], []] as PageSection[][],
                        }
                      : { heading: "", form_id: "" };

  return { id: createSectionId(), type, props };
}

/** URL slug for sites, pages and funnels: lowercase words joined by dashes. */
export function slugifySlug(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "page";
}

/** Read a string prop defensively from stored JSON. */
export function propText(props: SectionProps, key: string): string {
  const value = props[key];
  return typeof value === "string" ? value : "";
}

/** Read an items array prop defensively from stored JSON. */
export function propItems<T>(props: SectionProps, key: string): T[] {
  const value = props[key];
  return Array.isArray(value) ? (value as T[]) : [];
}
