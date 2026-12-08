import { contactName, type Contact } from "@/types/control/crm";
import type { PortalAccess } from "@/types/control/portal";
import { createPortalInvite } from "../../../portal/actions";
import {
  AccessRowActions,
  JoinLink,
  portalStatusBadgeClass,
} from "../../../portal/access-bits";
import SubmitButton from "../../../ui/submit-button";
import styles from "../../../ui/ui.module.css";

/**
 * "Client Portal" panel on the company profile: invite this
 * company's people to the portal, share join links (no email
 * is ever sent — the admin shares the link manually), and
 * revoke / reactivate access. Data comes from the page's own
 * query; `installed` is false until the portal migration has
 * been run, in which case the panel says so instead of
 * breaking the profile page.
 */
export default function CompanyPortalPanel({
  companyId,
  companyName,
  contacts,
  rows,
  origin,
  installed,
  canManage,
}: {
  companyId: string;
  companyName: string;
  contacts: Contact[];
  rows: PortalAccess[];
  origin: string;
  installed: boolean;
  canManage: boolean;
}) {
  const next = `/control/crm/companies/${companyId}`;
  const contactById = new Map(contacts.map((c) => [c.id, c]));

  return (
    <section className={styles.docSection}>
      <h2 className={styles.docSectionTitle}>Client Portal</h2>
      <p className={styles.docSectionHint}>
        Give {companyName} a login to follow their projects, see invoices and
        send requests.
      </p>

      {!installed ? (
        <p className={styles.cellMuted}>
          The Client Portal is not installed yet — run the Client Portal
          migration in Supabase to enable invites here.
        </p>
      ) : (
        <>
          {rows.length === 0 ? (
            <p className={styles.cellMuted}>
              No portal access for this company yet.
            </p>
          ) : (
            rows.map((row) => {
              const contact = row.contact_id
                ? contactById.get(row.contact_id)
                : undefined;
              return (
                <div key={row.id} className={styles.listRow}>
                  <span>
                    <span style={{ fontWeight: 600 }}>{row.email}</span>
                    {contact && (
                      <span className={styles.cellMuted}>
                        {" "}
                        · {contactName(contact)}
                      </span>
                    )}
                    {row.accepted_at && (
                      <span className={styles.cellMuted}>
                        {" "}
                        · accepted{" "}
                        {new Date(row.accepted_at).toLocaleDateString("en-GB")}
                      </span>
                    )}
                  </span>
                  <span className={styles.linkRow}>
                    <span className={portalStatusBadgeClass(row.status)}>
                      {row.status}
                    </span>
                    {canManage && (
                      <AccessRowActions
                        id={row.id}
                        status={row.status}
                        next={next}
                      />
                    )}
                  </span>
                </div>
              );
            })
          )}

          {rows
            .filter((row) => row.status === "invited")
            .map((row) => (
              <div key={`link-${row.id}`} style={{ marginTop: 12 }}>
                <p className={styles.label} style={{ marginBottom: 6 }}>
                  Join link for {row.email}
                </p>
                <JoinLink origin={origin} token={row.invite_token} />
              </div>
            ))}

          {canManage ? (
            <form
              action={createPortalInvite}
              className={styles.form}
              style={{ marginTop: 18 }}
            >
              <input type="hidden" name="company_id" value={companyId} />
              <input type="hidden" name="next" value={next} />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Invite email *</span>
                  <input
                    className={styles.input}
                    name="email"
                    type="email"
                    required
                    placeholder="client@company.com"
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Link to contact (optional)</span>
                  <select
                    className={styles.select}
                    name="contact_id"
                    defaultValue=""
                  >
                    <option value="">— Company-wide access —</option>
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                        {contact.email ? ` · ${contact.email}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className={styles.cellMuted} style={{ margin: 0 }}>
                No email is sent. Creating the invite gives you a join link
                above to share with your client yourself; they must sign up
                with this exact email address.
              </p>
              <div>
                <SubmitButton label="Create invite" pendingLabel="Creating…" />
              </div>
            </form>
          ) : (
            <p className={styles.cellMuted} style={{ marginTop: 14 }}>
              Only owners, admins and managers can invite clients to the
              portal.
            </p>
          )}
        </>
      )}
    </section>
  );
}
