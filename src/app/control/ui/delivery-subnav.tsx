"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CheckSquare2, Clock3, FolderKanban, LayoutGrid, ListTodo, Milestone, PanelsTopLeft, SlidersHorizontal } from "lucide-react";
import styles from "./delivery-subnav.module.css";

type Section = "projects" | "tasks";

const views = {
  projects: [
    { label: "Projects", href: "/control/projects", icon: FolderKanban },
    { label: "Templates", href: "/control/projects/templates", icon: PanelsTopLeft },
    { label: "Milestones", href: "/control/projects/milestones", icon: Milestone },
    { label: "Time tracking", href: "/control/projects/time", icon: Clock3 },
  ],
  tasks: [
    { label: "My Work", href: "/control/tasks", icon: ListTodo },
    { label: "Team", href: "/control/tasks/team", icon: CheckSquare2 },
    { label: "Board", href: "/control/tasks/board", icon: LayoutGrid },
    { label: "Calendar", href: "/control/tasks/calendar", icon: CalendarDays },
    { label: "Fields", href: "/control/tasks/fields", icon: SlidersHorizontal },
  ],
} satisfies Record<Section, { label: string; href: string; icon: typeof FolderKanban }[]>;

export default function DeliverySubnav({ section }: { section: Section }) {
  const pathname = usePathname();
  const items = views[section];

  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !items.some((item) => item.href !== href && pathname.startsWith(item.href));
  }

  return (
    <nav className={styles.nav} aria-label={`${section} views`}>
      <div className={styles.inner}>
        {items.map(({ label, href, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={`${styles.link} ${active ? styles.active : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={15} aria-hidden />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
