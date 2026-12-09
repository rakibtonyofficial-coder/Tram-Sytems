import Link from "next/link";
import { formatMoney } from "@/lib/control/invoicing";
import {
  formatPortalDate,
  getPortalOverview,
  getPortalProposals,
} from "@/lib/portal";
import PortalShell from "../portal-shell";
import styles from "../portal.module.css";

export const instant = false;

function proposalStatusBadge(status: string): string {
  switch (status) {
    case "accepted":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "rejected":
    case "expired":
      return `${styles.badge} ${styles.badgeRed}`;
    case "viewed":
      return `${styles.badge} ${styles.badgeBlue}`;
    default:
      return `${styles.badge} ${styles.badgeAmber}`;
  }
}

export default async function PortalProposalsPage() {
  const overview = await getPortalOverview();
  const proposals = overview ? await getPortalProposals() : null;

  return (
    <PortalShell>
      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.pageTitle}>Proposals</h1>
          <p className={styles.pageSubtitle}>
            Proposals your team has sent you. Open one to read it in full and
            accept it when you are ready.
          </p>
        </div>
      </div>

      <section className={styles.panel}>
        {proposals === null ? (
          // Access exists but the proposals RPC is unavailable
          // (portal-upgrade migration not run yet) — say so
          // honestly instead of pretending there are none.
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Proposals are not available yet</p>
            <p className={styles.emptyText}>
              This part of your portal is still being set up. Your team can
              share a proposal link with you directly in the meantime.
            </p>
          </div>
        ) : proposals.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No proposals yet</p>
            <p className={styles.emptyText}>
              When your team sends you a proposal, it will appear here.
            </p>
          </div>
        ) : (
          proposals.map((proposal) => (
            <div key={proposal.id} className={styles.listRow}>
              <div className={styles.rowMain}>
                <Link
                  href={`/q/${proposal.id}`}
                  className={styles.rowTitle}
                  target="_blank"
                  rel="noreferrer"
                >
                  {proposal.title}
                </Link>
                <div className={styles.rowMeta}>
                  {proposal.number} · issued{" "}
                  {formatPortalDate(proposal.issue_date)}
                  {proposal.expiry_date
                    ? ` · valid until ${formatPortalDate(proposal.expiry_date)}`
                    : ""}
                </div>
              </div>
              <span className={styles.rowTitle} style={{ fontWeight: 600 }}>
                {formatMoney(proposal.total_cents, proposal.currency)}
              </span>
              <span className={proposalStatusBadge(proposal.status)}>
                {proposal.status}
              </span>
            </div>
          ))
        )}
      </section>
    </PortalShell>
  );
}
