"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Filter, Search, Workflow } from "lucide-react";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

export type FunnelListItem = {
  id: string;
  name: string;
  slug: string;
  is_published: boolean;
  created_at: string;
  stepCount: number;
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function FunnelList({ funnels }: { funnels: FunnelListItem[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "published" | "draft">("all");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return funnels.filter((funnel) => {
      if (status === "published" && !funnel.is_published) return false;
      if (status === "draft" && funnel.is_published) return false;
      return !needle || `${funnel.name} ${funnel.slug}`.toLowerCase().includes(needle);
    });
  }, [funnels, query, status]);

  return (
    <>
      <section className={`${w.card} ${w.filterBar}`} aria-label="Filter funnels">
        <div className={w.filterTop}>
          <div>
            <h2 className={w.filterTitle}>Your funnels</h2>
            <span className={w.filterCount}>{filtered.length} of {funnels.length} funnels</span>
          </div>
          <label className={w.searchWrap}>
            <Search size={15} aria-hidden className={w.searchIcon} />
            <input className={`${ui.input} ${w.searchInput}`} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search funnels…" aria-label="Search funnels" />
          </label>
        </div>
        <div className={w.chipRow} role="group" aria-label="Filter funnel status">
          {(["all", "published", "draft"] as const).map((value) => (
            <button key={value} type="button" className={`${w.chipBtn} ${status === value ? w.chipBtnActive : ""}`} aria-pressed={status === value} onClick={() => setStatus(value)}>
              {value === "all" ? "All funnels" : value === "published" ? "Published" : "Drafts"}
            </button>
          ))}
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>{funnels.length ? "No funnels match" : "No funnels yet"}</p>
          <p className={ui.emptyText}>{funnels.length ? "Try a different search or status." : "Create your first funnel below; it starts with a landing page and a thank-you step."}</p>
        </div>
      ) : (
        <div className={w.resourceGrid}>
          {filtered.map((funnel) => (
            <article key={funnel.id} className={`${w.card} ${w.cardHover} ${w.resourceCard}`}>
              <div className={w.resourceCardTop}>
                <span className={w.resourceIcon}><Workflow size={19} aria-hidden /></span>
                <span className={`${w.pill} ${funnel.is_published ? w.pillLive : ""}`}>
                  <span className={w.pillDot} aria-hidden />{funnel.is_published ? "Published" : "Draft"}
                </span>
              </div>
              <h3 className={w.resourceTitle}>{funnel.name}</h3>
              <p className={w.resourceSlug}>/go/{funnel.slug}</p>
              <div className={w.resourceMeta}>
                <span><Filter size={14} aria-hidden /> {funnel.stepCount} steps</span>
                <span>Created {formatDate(funnel.created_at)}</span>
              </div>
              <div className={w.resourceActions}>
                <Link href={`/control/funnels/${funnel.id}`} className={`${ui.btnPrimary} ${ui.btnSmall}`}>Open builder <ArrowUpRight size={14} /></Link>
                {funnel.is_published && <a href={`/go/${funnel.slug}`} target="_blank" rel="noreferrer" className={`${ui.btnGhost} ${ui.btnSmall}`}>View live <ArrowUpRight size={14} /></a>}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
