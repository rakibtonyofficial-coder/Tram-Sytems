"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clock3,
  FolderKanban,
  Milestone,
  PanelsTopLeft,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Projects
 * section — rendered once by the projects layout above every
 * section page (it replaces the old DeliverySubnav strip).
 * Quiet segmented tabs: Projects / Templates / Milestones /
 * Time tracking, active state from the pathname.
 */
const ITEMS = [
  { label: "Projects", href: "/control/projects", icon: FolderKanban },
  { label: "Templates", href: "/control/projects/templates", icon: PanelsTopLeft },
  { label: "Milestones", href: "/control/projects/milestones", icon: Milestone },
  { label: "Time tracking", href: "/control/projects/time", icon: Clock3 },
];

export default function ProjectsViewBar() {
  const pathname = usePathname();

  // Same rule the old subnav used: exact match, or a prefix
  // match when no more-specific item claims the path (so a
  // project detail page lights up "Projects", a template
  // detail page lights up "Templates").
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
        aria-label="Project views"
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
