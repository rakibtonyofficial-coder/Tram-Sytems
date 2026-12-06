import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Company, type Contact, type Deal } from "@/types/control/crm";
import { updateCompany } from "../actions";
import styles from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function stageBadgeClass(stage: string): string {
  switch (stage) {
    case "customer":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "prospect":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "lead":
    case "partner":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function dealStatusBadgeClass(status: string): string {
  switch (status) {
    case "won":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "lost":
      return `${styles.badge} ${styles.badgeRed}`;
    case "open":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

export default async function CompanyProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: companyData } = await supabase
    .from("companies")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!companyData) notFound();
  const company = companyData as Company;

  const [{ data: contactsData }, { data: dealsData }] = await Promise.all([
    supabase
      .from("contacts")
      .select("*")
      .eq("company_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("first_name"),
    supabase
      .from("deals")
      .select("*")
      .eq("company_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false }),
  ]);

  const contacts = (contactsData ?? []) as Contact[];
  const deals = (dealsData ?? []) as Deal[];

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / CRM / Company</p>
          <h1 className={styles.title}>{company.name}</h1>
          <p className={styles.subtitle}>
            {company.industry ?? "Company profile"}
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={`${styles.badge} ${styles.badgePurple}`}>
            {contacts.length} contact{contacts.length === 1 ? "" : "s"}
          </span>
          <span className={styles.badge}>
            {deals.length} deal{deals.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Details</h2>
          <p className={styles.panelHint}>
            Profile information for this company.
          </p>
          <form action={updateCompany} className={styles.form}>
            <input type="hidden" name="id" value={company.id} />
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Company name *</span>
                <input
                  className={styles.input}
                  name="name"
                  defaultValue={company.name}
                  required
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Industry</span>
                <input
                  className={styles.input}
                  name="industry"
                  defaultValue={company.industry ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Website</span>
                <input
                  className={styles.input}
                  name="website"
                  defaultValue={company.website ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Email</span>
                <input
                  className={styles.input}
                  name="email"
                  type="email"
                  defaultValue={company.email ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Phone</span>
                <input
                  className={styles.input}
                  name="phone"
                  defaultValue={company.phone ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Address</span>
                <input
                  className={styles.input}
                  name="address"
                  defaultValue={company.address ?? ""}
                />
              </label>
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Notes</span>
              <textarea
                className={styles.textarea}
                name="notes"
                defaultValue={company.notes ?? ""}
              />
            </label>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Contacts at this company</h2>
          <p className={styles.panelHint}>
            People linked to {company.name}.
          </p>
          {contacts.length === 0 ? (
            <p className={styles.cellMuted}>
              No contacts linked yet. Add a contact and choose this company.
            </p>
          ) : (
            contacts.map((contact) => (
              <div key={contact.id} className={styles.listRow}>
                <span>
                  <Link href={`/control/crm/contacts/${contact.id}`} style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}>
                    {contactName(contact)}
                  </Link>
                  {contact.job_title && (
                    <span className={styles.cellMuted}>
                      {" "}
                      · {contact.job_title}
                    </span>
                  )}
                </span>
                <span className={stageBadgeClass(contact.lifecycle_stage)}>
                  {contact.lifecycle_stage}
                </span>
              </div>
            ))
          )}

          <hr className={styles.divider} />

          <h3 className={styles.panelTitle}>Deals</h3>
          <p className={styles.panelHint}>
            Pipeline deals linked to this company.
          </p>
          {deals.length === 0 ? (
            <p className={styles.cellMuted}>
              No deals for this company yet.
            </p>
          ) : (
            deals.map((deal) => (
              <div key={deal.id} className={styles.listRow}>
                <Link href="/control/pipeline" style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}>{deal.title}</Link>
                <span className={styles.linkRow}>
                  <span className={styles.cellMuted}>
                    {deal.currency} {Number(deal.value).toLocaleString()}
                  </span>
                  <span className={dealStatusBadgeClass(deal.status)}>
                    {deal.status}
                  </span>
                </span>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
