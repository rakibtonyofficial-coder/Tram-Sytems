"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./portal.module.css";

const ITEMS = [
  { name: "Overview", href: "/portal", exact: true },
  { name: "Projects", href: "/portal/projects", exact: false },
  { name: "Invoices", href: "/portal/invoices", exact: false },
  { name: "Proposals", href: "/portal/proposals", exact: false },
  { name: "Requests", href: "/portal/requests", exact: false },
];

export default function PortalNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="Portal">
      {ITEMS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}
          >
            {item.name}
          </Link>
        );
      })}
    </nav>
  );
}
