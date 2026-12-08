"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BarChart3, CalendarClock } from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Analytics
 * section — rendered once by the analytics layout above every
 * section page. Quiet segmented tabs: Overview / Custom Reports
 * / Scheduled Reports, active state from the pathname.
 */
const ITEMS = [
  { label: "Overview", href: "/control/analytics", icon: Activity },
  { label: "Custom Reports", href: "/control/analytics/reports", icon: BarChart3 },
  {
    label: "Scheduled Reports",
    href: "/control/analytics/scheduled",
    icon: CalendarClock,
  },
];

export default function AnalyticsViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so a report view page lights up "Custom
  // Reports", not "Overview").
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
        aria-label="Analytics views"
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
