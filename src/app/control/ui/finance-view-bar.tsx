"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  Receipt,
  Repeat,
  Wallet,
} from "lucide-react";
import styles from "./task-list.module.css";

/**
 * The single Notion-style view bar for the whole Finance
 * section — rendered by the finance and invoices layouts above
 * every section page. Quiet segmented tabs: Overview / Invoices
 * / Payments / Expenses / Recurring / Reports, active state
 * from the pathname.
 */
const ITEMS = [
  { label: "Overview", href: "/control/finance", icon: LayoutDashboard },
  { label: "Invoices", href: "/control/invoices", icon: Receipt },
  { label: "Payments", href: "/control/finance/payments", icon: CreditCard },
  { label: "Expenses", href: "/control/finance/expenses", icon: Wallet },
  { label: "Recurring", href: "/control/finance/recurring", icon: Repeat },
  { label: "Reports", href: "/control/finance/reports", icon: BarChart3 },
];

export default function FinanceViewBar() {
  const pathname = usePathname();

  // Exact match, or a prefix match when no more-specific item
  // claims the path (so /control/finance/payments lights up
  // "Payments", not "Overview", and an invoice detail page
  // lights up "Invoices").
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
        aria-label="Finance views"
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
