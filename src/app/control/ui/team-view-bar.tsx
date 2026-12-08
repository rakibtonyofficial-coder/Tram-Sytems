"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Users, UsersRound } from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Team section —
 * rendered once by the team layout above every section page.
 * Quiet segmented tabs: Members / People / Departments, active
 * state from the pathname.
 */
const ITEMS = [
  { label: "Members", href: "/control/team", icon: UsersRound },
  { label: "People", href: "/control/team/people", icon: Users },
  { label: "Departments", href: "/control/team/departments", icon: Building2 },
];

export default function TeamViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so a person page lights up "People", not
  // "Members").
  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !ITEMS.some(
      (item) => item.href !== href && pathname.startsWith(item.href),
    );
  }

  return (
    <div className={styles.viewBar}>
      <div className={styles.viewTabs} role="tablist" aria-label="Team views">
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
