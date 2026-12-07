export type SectionType =
  | "hero"
  | "richtext"
  | "features"
  | "testimonials"
  | "pricing"
  | "faq"
  | "cta"
  | "form"
  | "lead_form";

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
];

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
