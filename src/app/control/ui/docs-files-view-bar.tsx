"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, FolderOpen } from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single view bar for the Docs & Files section — rendered
 * once by the section layout above the Docs and Files pages.
 */
const ITEMS = [
  { label: "Docs", href: "/control/docs-files", icon: FileText },
  { label: "Files", href: "/control/docs-files/files", icon: FolderOpen },
];

export default function DocsFilesViewBar() {
  const pathname = usePathname();

  function isActive(href: string) {
    if (pathname === href) return true;
    if (!pathname.startsWith(`${href}/`)) return false;
    return !ITEMS.some(
      (item) => item.href !== href && pathname.startsWith(item.href),
    );
  }

  return (
    <div className={styles.viewBar}>
      <div className={styles.viewTabs} role="tablist" aria-label="Docs and files views">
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
