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

type CategoryFilter = TemplateCategory | "All";

/**
 * GHL-style template picker: category chips + search filter the
 * grid instantly on the client (the template definitions are an
 * in-code module, so filtering costs zero requests). Cards lazy-
 * mount their previews, so first paint stays fast with any count.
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

  const chipStyle = (active: boolean): React.CSSProperties => ({
    padding: "7px 13px",
    borderRadius: 999,
    border: "1px solid var(--tc-border)",
    background: active ? "var(--tc-red)" : "var(--tc-panel)",
    color: active ? "#FFFFFF" : "var(--tc-muted)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  });

  return (
    <div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          marginBottom: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
          }}
          role="group"
          aria-label="Filter templates by category"
        >
          <button
            type="button"
            style={chipStyle(category === "All")}
            onClick={() => setCategory("All")}
            aria-pressed={category === "All"}
          >
            All
          </button>
          {TEMPLATE_CATEGORIES.map((entry) => (
            <button
              key={entry}
              type="button"
              style={chipStyle(category === entry)}
              onClick={() => setCategory(entry)}
              aria-pressed={category === entry}
            >
              {entry}
            </button>
          ))}
        </div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginLeft: "auto",
            flex: "0 1 260px",
          }}
        >
          <Search size={15} aria-hidden style={{ color: "var(--tc-muted)" }} />
          <input
            className={ui.input}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search templates…"
            aria-label="Search templates"
          />
        </label>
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
