"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, CalendarDays, Inbox, List, Tag } from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the Bookings section —
 * rendered once by the bookings layout above every section
 * page. Quiet segmented tabs: Calendar / All bookings /
 * Requests, active state from the pathname.
 */
const ITEMS = [
  { label: "Calendar", href: "/control/bookings", icon: CalendarDays },
  { label: "All bookings", href: "/control/bookings/list", icon: List },
  { label: "Requests", href: "/control/bookings/requests", icon: Inbox },
  { label: "Types", href: "/control/bookings/types", icon: Tag },
  {
    label: "Availability",
    href: "/control/bookings/availability",
    icon: CalendarClock,
  },
];

export default function BookingsViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so a booking detail page lights up
  // "Calendar", the section's landing view).
  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !ITEMS.some(
      (item) => item.href !== href && pathname.startsWith(item.href),
    );
  }

  return (
    <div className={styles.viewBar}>
      <div className={styles.viewTabs} role="tablist" aria-label="Bookings views">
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
