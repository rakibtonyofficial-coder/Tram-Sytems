"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BellRing,
  BriefcaseBusiness,
  CopyCheck,
  Layers,
  UserPlus,
  Users,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole CRM section —
 * rendered once by the CRM layout (and by the follow-ups layout,
 * since Follow-ups now lives inside CRM) above every section
 * page. Quiet segmented tabs: Contacts / Companies / Leads /
 * Segments / Follow-ups, active state from the pathname.
 */
const ITEMS = [
  { label: "Contacts", href: "/control/crm/contacts", icon: Users },
  { label: "Companies", href: "/control/crm/companies", icon: BriefcaseBusiness },
  { label: "Leads", href: "/control/crm/leads", icon: UserPlus },
  { label: "Segments", href: "/control/crm/segments", icon: Layers },
  { label: "Duplicates", href: "/control/crm/duplicates", icon: CopyCheck },
  { label: "Follow-ups", href: "/control/follow-ups", icon: BellRing },
];

export default function CrmViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so a contact detail page lights up
  // "Contacts").
  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !ITEMS.some(
      (item) => item.href !== href && pathname.startsWith(item.href),
    );
  }

  return (
    <div className={styles.viewBar}>
      <div className={styles.viewTabs} role="tablist" aria-label="CRM views">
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
