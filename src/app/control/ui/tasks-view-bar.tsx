"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  LayoutGrid,
  SlidersHorizontal,
  Table2,
  Users,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Tasks area —
 * rendered on the list, team, board, calendar and fields pages so
 * the section has exactly ONE tab row (it replaces the old
 * DeliverySubnav strip). Left: Table / Board / Calendar tabs plus
 * quiet text links for Team and Fields. Right: an optional slot —
 * the task list passes its red New button.
 */
export default function TasksViewBar({ right }: { right?: ReactNode }) {
  const pathname = usePathname();
  const inSection = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const tabs = [
    {
      label: "Table",
      href: "/control/tasks",
      icon: Table2,
      active: pathname === "/control/tasks",
    },
    {
      label: "Board",
      href: "/control/tasks/board",
      icon: LayoutGrid,
      active: inSection("/control/tasks/board"),
    },
    {
      label: "Calendar",
      href: "/control/tasks/calendar",
      icon: CalendarDays,
      active: inSection("/control/tasks/calendar"),
    },
  ];
  const links = [
    {
      label: "Team",
      href: "/control/tasks/team",
      icon: Users,
      active: inSection("/control/tasks/team"),
    },
    {
      label: "Fields",
      href: "/control/tasks/fields",
      icon: SlidersHorizontal,
      active: inSection("/control/tasks/fields"),
    },
  ];

  return (
    <div className={styles.viewBar}>
      <div className={styles.viewBarLeft}>
        <div className={styles.viewTabs} role="tablist" aria-label="Task views">
          {tabs.map(({ label, href, icon: Icon, active }) => (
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
          ))}
        </div>
        <nav className={styles.viewLinks} aria-label="More task views">
          {links.map(({ label, href, icon: Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`${styles.viewLink} ${active ? styles.viewLinkActive : ""}`}
            >
              <Icon size={14} aria-hidden /> {label}
            </Link>
          ))}
        </nav>
      </div>
      {right}
    </div>
  );
}
