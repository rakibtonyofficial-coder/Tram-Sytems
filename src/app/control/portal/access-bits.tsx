import type { PortalAccessStatus } from "@/types/control/portal";
import { reactivatePortalAccess, revokePortalAccess } from "./actions";
import styles from "../ui/ui.module.css";

/** Shared bits for the Client Portal admin surfaces. */

export function portalStatusBadgeClass(status: PortalAccessStatus): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "invited":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "revoked":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return styles.badge;
  }
}

export const PORTAL_ADMIN_ERRORS: Record<string, string> = {
  forbidden: "Only owners, admins and managers can manage portal access.",
  "email-required": "Enter the client's email address for the invite.",
  "company-not-found": "That company was not found in this workspace.",
  "contact-not-found": "That contact was not found in this workspace.",
  "contact-company-mismatch":
    "That contact belongs to a different company. Clear the company or pick one of its contacts.",
  "client-required": "Pick a company or a contact for the invite.",
  "invite-failed":
    "The invite could not be created. If this keeps happening, check that the Client Portal migration has been run.",
  "update-failed": "The change could not be saved. Please try again.",
  "not-found": "That portal access row was not found.",
  "missing-id": "Missing access row.",
};

export const PORTAL_ADMIN_MESSAGES: Record<string, string> = {
  invited:
    "Invite created. No email is sent — copy the join link below and share it with your client.",
  revoked: "Portal access revoked. The client can no longer sign in to data.",
  reactivated: "Portal access reactivated.",
};

export { default as JoinLink } from "./join-link";

export function AccessRowActions({
  id,
  status,
  next,
}: {
  id: string;
  status: PortalAccessStatus;
  next: string;
}) {
  if (status === "revoked") {
    return (
      <form action={reactivatePortalAccess}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="next" value={next} />
        <button type="submit" className={`${styles.btnGhost} ${styles.btnSmall}`}>
          Reactivate
        </button>
      </form>
    );
  }
  return (
    <form action={revokePortalAccess}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" className={`${styles.btnDanger} ${styles.btnSmall}`}>
        Revoke
      </button>
    </form>
  );
}
