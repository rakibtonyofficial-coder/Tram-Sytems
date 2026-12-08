"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CircleDot,
  FileText,
  Layers,
  Package,
  SquareKanban,
  TrendingUp,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Pipeline
 * section — rendered by the pipeline, sales and products
 * layouts (the section's pages live in those three folders)
 * above every section page. Quiet segmented tabs: Board /
 * Opportunities / Pipelines / Forecasting / Proposals /
 * Products & Services, active state from the pathname.
 */
const ITEMS = [
  { label: "Board", href: "/control/pipeline", icon: SquareKanban },
  { label: "Opportunities", href: "/control/sales/opportunities", icon: CircleDot },
  { label: "Pipelines", href: "/control/sales/pipelines", icon: Layers },
  { label: "Forecasting", href: "/control/sales/forecasting", icon: TrendingUp },
  { label: "Proposals", href: "/control/sales/proposals", icon: FileText },
  { label: "Products & Services", href: "/control/products", icon: Package },
];

export default function PipelineViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so a deal page lights up "Board", a
  // pipeline detail page lights up "Pipelines").
  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !ITEMS.some(
      (item) => item.href !== href && pathname.startsWith(item.href),
    );
  }

  return (
    <div className={styles.viewBar}>
      <div
        className={styles.viewTabs}
        role="tablist"
        aria-label="Pipeline views"
      >
        {ITEMS.map(({ label, href, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              role="tab"
              aria-selected={active}
              aria-current={active ? "page" : undefined}
              className={`${styles.viewTab} ${active ? styles.viewTabActive : ""}`}
            >
              <Icon size={14} aria-hidden /> {label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
