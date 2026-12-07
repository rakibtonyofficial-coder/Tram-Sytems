import { headers } from "next/headers";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Contact } from "@/types/control/crm";
import type { PortalAccess } from "@/types/control/portal";
import SubmitButton from "../ui/submit-button";
import {
  AccessRowActions,
  JoinLink,
  PORTAL_ADMIN_ERRORS,
  PORTAL_ADMIN_MESSAGES,
  portalStatusBadgeClass,
} from "./access-bits";
import { createPortalInvite } from "./actions";
import styles from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type CompanyOption = { id: string; name: string };

export default async function ClientPortalAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; portal?: string }>;
}) {
  const { error, portal } = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const headerStore = await headers();
  const proto = headerStore.get("x-forwarded-proto") ?? "https";
  const host = headerStore.get("host") ?? "localhost:3000";
  const origin = `${proto}://${host}`;

  const { data: accessData, error: accessError } = await supabase
    .from("client_portal_access")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  const installed = !accessError;
  const rows = (accessData ?? []) as PortalAccess[];

  const [{ data: companiesData }, { data: contactsData }] = await Promise.all([
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
    supabase
      .from("contacts")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("first_name"),
  ]);

  const companies = (companiesData ?? []) as CompanyOption[];
  const contacts = (contactsData ?? []) as Contact[];
  const companyById = new Map(companies.map((c) => [c.id, c.name]));
  const contactById = new Map(contacts.map((c) => [c.id, c]));

  const canManage = ["owner", "admin", "manager"].includes(context.role);
  const pendingCount = rows.filter((r) => r.status === "invited").length;
  const activeCount = rows.filter((r) => r.status === "active").length;

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Client Portal</p>
          <h1 className={styles.title}>Client Portal</h1>
          <p className={styles.subtitle}>
            Give clients their own login to follow projects, see invoices and
            send requests — scoped to just their company.
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={`${styles.badge} ${styles.badgeGreen}`}>
            {activeCount} active
          </span>
          <span className={`${styles.badge} ${styles.badgeAmber}`}>
            {pendingCount} invited
          </span>
        </div>
      </div>

      {error && (
        <div className={styles.error} style={{ marginBottom: 16 }}>
          {PORTAL_ADMIN_ERRORS[error] ?? "Something went wrong."}
        </div>
      )}
      {portal && PORTAL_ADMIN_MESSAGES[portal] && (
        <div className={styles.notice} style={{ marginBottom: 16 }}>
          {PORTAL_ADMIN_MESSAGES[portal]}
        </div>
      )}

      {!installed ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Portal is not installed yet</h2>
          <p className={styles.panelHint}>
            The client_portal_access table was not found. Run the Client
            Portal migration (20261208003000_client_portal.sql) in Supabase,
            then reload this page.
          </p>
        </section>
      ) : (
        <>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Invite a client</h2>
            <p className={styles.panelHint}>
              Creates a portal invite and a shareable join link. No email is
              sent — you share the link with your client yourself. The client
              must sign up with the same email address you invite.
            </p>
            <form action={createPortalInvite} className={styles.form}>
              <input type="hidden" name="next" value="/control/portal" />
              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Company</span>
                  <select
                    className={styles.select}
                    name="company_id"
                    defaultValue=""
                  >
                    <option value="">— Pick from the contact instead —</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Contact (optional)</span>
                  <select
                    className={styles.select}
                    name="contact_id"
                    defaultValue=""
                  >
                    <option value="">— Company-wide access —</option>
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                        {contact.company_id
                          ? ` · ${companyById.get(contact.company_id) ?? ""}`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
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
              </div>
              <div>
                <SubmitButton
                  label="Create invite"
                  pendingLabel="Creating…"
                />
              </div>
            </form>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Portal access</h2>
            <p className={styles.panelHint}>
              Everyone who can sign in to a client portal in this workspace.
              Requests clients send appear as tasks on their projects.
            </p>
            {rows.length === 0 ? (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>No portal access yet</p>
                <p className={styles.emptyText}>
                  Invite your first client above — they will get a link to
                  create their account and activate their portal.
                </p>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Accepted</th>
                      <th>Join link</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const contact = row.contact_id
                        ? contactById.get(row.contact_id)
                        : undefined;
                      const clientLabel =
                        (row.company_id
                          ? companyById.get(row.company_id)
                          : undefined) ??
                        (contact ? contactName(contact) : undefined) ??
                        "—";
                      return (
                        <tr key={row.id}>
                          <td className={styles.cellStrong}>
                            {clientLabel}
                            {contact && row.company_id && (
                              <div className={styles.cellMuted}>
                                via {contactName(contact)}
                              </div>
                            )}
                          </td>
                          <td>{row.email}</td>
                          <td>
                            <span className={portalStatusBadgeClass(row.status)}>
                              {row.status}
                            </span>
                          </td>
                          <td className={styles.cellMuted}>
                            {row.accepted_at
                              ? new Date(row.accepted_at).toLocaleDateString(
                                  "en-GB"
                                )
                              : "—"}
                          </td>
                          <td>
                            {row.status === "invited" ? (
                              <JoinLink origin={origin} token={row.invite_token} />
                            ) : (
                              <span className={styles.cellMuted}>—</span>
                            )}
                          </td>
                          <td>
                            {canManage && (
                              <AccessRowActions
                                id={row.id}
                                status={row.status}
                                next="/control/portal"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
