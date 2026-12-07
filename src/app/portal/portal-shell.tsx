import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPortalOverview } from "@/lib/portal";
import { portalSignOut } from "./actions";
import PortalNav from "./portal-nav";
import styles from "./portal.module.css";

/**
 * The authenticated portal frame. Every data page renders its
 * content inside this shell:
 * - no session            → redirect to /portal/login
 * - session, no access    → a clear "no portal access" card
 * - session + active access → workspace-branded header + nav
 * Portal users are not workspace members; nothing from the
 * control shell is reused here.
 */
export default async function PortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/portal/login");
  }

  const overview = await getPortalOverview();

  if (!overview) {
    return (
      <div className={styles.authWrap}>
        <div className={styles.authCard}>
          <p className={styles.authKicker}>Client Portal</p>
          <h1 className={styles.authTitle}>No portal access yet</h1>
          <p className={styles.authText}>
            You are signed in as {user.email}, but this account is not linked
            to a client portal. If your team sent you an invite link, open it
            while signed in with the email address it was sent to. Otherwise,
            please ask your team to invite you.
          </p>
          <form action={portalSignOut}>
            <button type="submit" className={styles.btnGhost}>
              Sign out
            </button>
          </form>
        </div>
      </div>
    );
  }

  const clientLine = [overview.company_name, overview.contact_name]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brandRow}>
            <div>
              <p className={styles.brandKicker}>Client Portal</p>
              <p className={styles.brandName}>
                {overview.workspace_name ?? "Your workspace"}
              </p>
              {clientLine && <p className={styles.clientLine}>{clientLine}</p>}
            </div>
            <form action={portalSignOut} className={styles.signOutForm}>
              <button type="submit" className={styles.btnGhost}>
                Sign out
              </button>
            </form>
          </div>
          <PortalNav />
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </>
  );
}

/** Status pill classes shared by the portal pages. */
export function projectStatusBadge(status: string): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "completed":
      return `${styles.badge} ${styles.badgeBlue}`;
    case "on_hold":
    case "at_risk":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "cancelled":
    case "archived":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return styles.badge;
  }
}

export function taskStatusBadge(status: string | null): string {
  switch (status) {
    case "done":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "in_progress":
      return `${styles.badge} ${styles.badgeBlue}`;
    case "review":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "blocked":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return styles.badge;
  }
}

export function invoiceStatusBadge(status: string): string {
  switch (status) {
    case "paid":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "overdue":
      return `${styles.badge} ${styles.badgeRed}`;
    case "sent":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

export function humanStatus(status: string | null): string {
  if (!status) return "Received";
  return status.replace(/_/g, " ");
}
