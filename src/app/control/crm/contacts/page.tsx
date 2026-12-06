import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Contact } from "@/types/control/crm";
import CrmHeader, { CrmNotReadyNotice } from "../crm-header";
import { createContact } from "./actions";
import styles from "../crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;

type ContactRow = Contact & {
  companies: { name: string } | null;
};

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  let query = supabase
    .from("contacts")
    .select("*, companies(name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (params.stage && (STAGES as readonly string[]).includes(params.stage)) {
    query = query.eq("lifecycle_stage", params.stage);
  }

  if (params.q) {
    const term = `%${params.q}%`;
    query = query.or(
      `first_name.ilike.${term},last_name.ilike.${term},email.ilike.${term},phone.ilike.${term}`
    );
  }

  const { data, error } = await query;
  const contacts = (data ?? []) as ContactRow[];

  const { data: companies } = await supabase
    .from("companies")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("name");

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / CRM"
        title="Contacts"
        subtitle={`${contacts.length} contact${contacts.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong saving that contact. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <input
            className={styles.input}
            name="q"
            placeholder="Search name, email, phone..."
            defaultValue={params.q ?? ""}
            style={{ flex: "1 1 240px" }}
          />
          <select className={styles.select} name="stage" defaultValue={params.stage ?? ""}>
            <option value="">All stages</option>
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.buttonSecondary}>
            Filter
          </button>
        </form>

        {contacts.length === 0 && !error ? (
          <div className={styles.empty}>
            No contacts yet. Add your first contact below — every lead, prospect and client lives here.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Company</th>
                  <th>Stage</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((contact) => (
                  <tr key={contact.id}>
                    <td>
                      <Link href={`/control/crm/contacts/${contact.id}`}>
                        {contactName(contact)}
                      </Link>
                      {contact.job_title && (
                        <div className={styles.muted}>{contact.job_title}</div>
                      )}
                    </td>
                    <td>{contact.companies?.name ?? "—"}</td>
                    <td>
                      <span className={styles.badge}>{contact.lifecycle_stage}</span>
                    </td>
                    <td>{contact.email ?? "—"}</td>
                    <td>{contact.phone ?? "—"}</td>
                    <td>{contact.source ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Add a contact</h2>
        <form action={createContact}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              First name *
              <input className={styles.input} name="first_name" required />
            </label>
            <label className={styles.field}>
              Last name
              <input className={styles.input} name="last_name" />
            </label>
            <label className={styles.field}>
              Email
              <input className={styles.input} name="email" type="email" />
            </label>
            <label className={styles.field}>
              Phone
              <input className={styles.input} name="phone" />
            </label>
            <label className={styles.field}>
              Job title
              <input className={styles.input} name="job_title" />
            </label>
            <label className={styles.field}>
              Company
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Stage
              <select className={styles.select} name="lifecycle_stage" defaultValue="lead">
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Source
              <input className={styles.input} name="source" placeholder="Facebook, referral, website..." />
            </label>
          </div>
          <label className={styles.field} style={{ marginBottom: 12 }}>
            Notes
            <textarea className={styles.textarea} name="notes" />
          </label>
          <button type="submit" className={styles.button}>
            Add contact
          </button>
        </form>
      </section>
    </main>
  );
}
