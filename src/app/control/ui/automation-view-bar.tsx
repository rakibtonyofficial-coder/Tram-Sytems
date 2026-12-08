"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  LayoutTemplate,
  ScrollText,
  Workflow,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Automation
 * section — rendered once by the automation layout above every
 * section page. Quiet segmented tabs: Overview / Workflows /
 * Templates / Execution Logs, active state from the pathname.
 *
 * It hides itself on the workflow builder route
 * (/control/automation/workflows/[id]): the builder is a
 * focused editor with its own header tab row (Builder /
 * Settings / Execution logs), and stacking the section bar
 * above it would duplicate that row.
 */
const ITEMS = [
  { label: "Overview", href: "/control/automation", icon: LayoutDashboard },
  { label: "Workflows", href: "/control/automation/workflows", icon: Workflow },
  { label: "Templates", href: "/control/automation/templates", icon: LayoutTemplate },
  { label: "Execution Logs", href: "/control/automation/logs", icon: ScrollText },
];

export default function AutomationViewBar() {
  const pathname = usePathname();

  if (pathname.startsWith("/control/automation/workflows/")) return null;

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so the workflows list lights up
  // "Workflows", not "Overview").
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
        aria-label="Automation views"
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
