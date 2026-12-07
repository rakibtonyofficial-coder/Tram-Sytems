"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import SoonBadge from "./soon-badge";
import styles from "./websites-subnav.module.css";

type SubnavLink = {
  name: string;
  href: string;
  isActive: (pathname: string) => boolean;
};

const LINKS: SubnavLink[] = [
  {
    name: "Overview",
    href: "/control/websites",
    isActive: (p) => p === "/control/websites",
  },
  {
    name: "Websites",
    href: "/control/pages",
    isActive: (p) =>
      p.startsWith("/control/pages") &&
      !p.startsWith("/control/pages/templates"),
  },
  {
    name: "Funnels",
    href: "/control/funnels",
    isActive: (p) => p.startsWith("/control/funnels"),
  },
  {
    name: "Templates",
    href: "/control/pages/templates",
    isActive: (p) => p.startsWith("/control/pages/templates"),
  },
  {
    name: "Forms",
    href: "/control/forms",
    isActive: (p) => p.startsWith("/control/forms"),
  },
];

const SOON_ITEMS = [
  "Blogs",
  "Webinars",
  "Surveys",
  "Quizzes",
  "Chat Widget",
  "Memberships",
  "Custom Domains",
];

/**
 * GoHighLevel-style secondary navigation for the Websites area:
 * one persistent bar across the hub, pages, funnels and templates
 * routes so moving inside the section never hunts through the main
 * sidebar. Features that do not exist yet are shown as honest SOON
 * items — visible, badged, and deliberately not links.
 */
export default function WebsitesSubnav() {
  const pathname = usePathname() ?? "";

  return (
    <nav className={styles.bar} aria-label="Websites section">
      {LINKS.map((link) => (
        <Link
          key={link.name}
          href={link.href}
          className={`${styles.item} ${link.isActive(pathname) ? styles.itemActive : ""}`}
          aria-current={link.isActive(pathname) ? "page" : undefined}
        >
          {link.name}
        </Link>
      ))}
      <span className={styles.divider} aria-hidden />
      {SOON_ITEMS.map((name) => (
        <span key={name} className={styles.soonItem} aria-disabled="true">
          {name}
          <SoonBadge />
        </span>
      ))}
    </nav>
  );
}
