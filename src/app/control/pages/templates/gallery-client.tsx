"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  PAGE_TEMPLATES,
  TEMPLATE_CATEGORIES,
  type TemplateCategory,
} from "@/lib/control/page-templates";
import TemplateCard, { type SiteOption } from "../template-card";
import ui from "../../ui/ui.module.css";
import w from "../../ui/websites-ui.module.css";

type CategoryFilter = TemplateCategory | "All";

/**
 * GHL-style template picker: a clean white filter bar (title +
 * count on the left, search on the right, category chips beneath)
 * over the card grid. Filtering is instant and client-side — the
 * template definitions are an in-code module, so it costs zero
 * requests — and cards lazy-mount their previews, so first paint
 * stays fast with any template count.
 */
export default function GalleryClient({ sites }: { sites: SiteOption[] }) {
  const [category, setCategory] = useState<CategoryFilter>("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return PAGE_TEMPLATES.filter((template) => {
      if (category !== "All" && template.category !== category) return false;
      if (!needle) return true;
      const haystack =
        `${template.name} ${template.audience} ${template.description} ${template.category}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [category, query]);

  const chip = (value: CategoryFilter, label: string) => (
    <button
      key={value}
      type="button"
      className={`${w.chipBtn} ${category === value ? w.chipBtnActive : ""}`}
      onClick={() => setCategory(value)}
      aria-pressed={category === value}
    >
      {label}
    </button>
  );

  return (
    <div>
      <div className={`${w.card} ${w.filterBar}`}>
        <div className={w.filterTop}>
          <h2 className={w.filterTitle}>Browse templates</h2>
          <span className={w.filterCount}>
            {filtered.length} of {PAGE_TEMPLATES.length} template
            {PAGE_TEMPLATES.length === 1 ? "" : "s"}
            {category !== "All" ? ` in ${category}` : ""}
          </span>
          <label className={w.searchWrap}>
            <Search size={15} aria-hidden className={w.searchIcon} />
            <input
              className={`${ui.input} ${w.searchInput}`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates…"
              aria-label="Search templates"
            />
          </label>
        </div>
        <div
          className={w.chipRow}
          role="group"
          aria-label="Filter templates by category"
        >
          {chip("All", "All")}
          {TEMPLATE_CATEGORIES.map((entry) => chip(entry, entry))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No templates match</p>
          <p className={ui.emptyText}>
            Try a different category or a shorter search.
          </p>
        </div>
      ) : (
        <div className={ui.grid3}>
          {filtered.map((template) => (
            <TemplateCard
              key={template.id}
              templateId={template.id}
              sites={sites}
            />
          ))}
        </div>
      )}
    </div>
  );
}
