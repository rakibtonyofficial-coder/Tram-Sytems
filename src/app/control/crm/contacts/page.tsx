import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Contact } from "@/types/control/crm";
import { CrmNotReadyNotice } from "../crm-header";
import { createContact } from "./actions";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;

type ContactRow = Contact & {
  companies: { name: string } | null;
};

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

  const leadCount = contacts.filter((c) => c.lifecycle_stage === "lead").length;
  const customerCount = contacts.filter(
    (c) => c.lifecycle_stage === "customer"
  ).length;

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / CRM</p>
          <h1 className={styles.title}>
            Contacts, <em>connected.</em>
          </h1>
          <p className={styles.subtitle}>
            {contacts.length} contact{contacts.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name} — every lead, prospect and client in one
            place.
          </p>
        </div>
      </div>

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.error}>
          Something went wrong saving that contact. Please check the fields and
          try again.
        </div>
      )}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Contacts in view</p>
          <p className={styles.statValue}>{contacts.length}</p>
          <p className={styles.statHint}>in {context.workspace.name}</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Leads</p>
          <p className={styles.statValue}>{leadCount}</p>
          <p className={styles.statHint}>waiting for a first touch</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Customers</p>
          <p className={styles.statValue}>{customerCount}</p>
          <p className={styles.statHint}>converted and active</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Companies</p>
          <p className={styles.statValue}>{(companies ?? []).length}</p>
          <p className={styles.statHint}>available to link</p>
        </div>
      </div>

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <input
            className={`${styles.input} ${styles.grow}`}
            name="q"
            placeholder="Search name, email, phone..."
            defaultValue={params.q ?? ""}
          />
          <select
            className={styles.select}
            name="stage"
            defaultValue={params.stage ?? ""}
          >
            <option value="">All stages</option>
            {STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Filter
          </button>
        </form>

        <div style={{ height: 18 }} />

        {contacts.length === 0 && !error ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No contacts yet</p>
            <p className={styles.emptyText}>
              Add your first contact below — every lead, prospect and client
              lives here.
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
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
                        <div className={styles.cellMuted}>
                          {contact.job_title}
                        </div>
                      )}
                    </td>
                    <td>{contact.companies?.name ?? "—"}</td>
                    <td>
                      <span className={stageBadgeClass(contact.lifecycle_stage)}>
                        {contact.lifecycle_stage}
                      </span>
                    </td>
                    <td className={styles.cellMuted}>{contact.email ?? "—"}</td>
                    <td className={styles.cellMuted}>{contact.phone ?? "—"}</td>
                    <td className={styles.cellMuted}>
                      {contact.source ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add a contact</h2>
        <p className={styles.panelHint}>
          New leads start as a contact — move them through stages as the
          relationship grows.
        </p>
        <form action={createContact} className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>First name *</span>
              <input className={styles.input} name="first_name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Last name</span>
              <input className={styles.input} name="last_name" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Email</span>
              <input className={styles.input} name="email" type="email" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Phone</span>
              <input className={styles.input} name="phone" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Job title</span>
              <input className={styles.input} name="job_title" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Company</span>
              <select className={styles.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Stage</span>
              <select
                className={styles.select}
                name="lifecycle_stage"
                defaultValue="lead"
              >
                {STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Source</span>
              <input
                className={styles.input}
                name="source"
                placeholder="Facebook, referral, website..."
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Notes</span>
            <textarea className={styles.textarea} name="notes" />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Add contact
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
