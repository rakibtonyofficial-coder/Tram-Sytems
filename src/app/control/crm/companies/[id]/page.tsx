import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Company, type Contact, type Deal } from "@/types/control/crm";
import CrmHeader from "../../crm-header";
import { updateCompany } from "../actions";
import styles from "../../crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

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
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / CRM / Company"
        title={company.name}
        subtitle={company.industry ?? "Company profile"}
      />

      <div className={styles.twoCol}>
        <section className={styles.panel}>
          <h2 style={{ marginTop: 0 }}>Details</h2>
          <form action={updateCompany}>
            <input type="hidden" name="id" value={company.id} />
            <div className={styles.formGrid}>
              <label className={styles.field}>
                Company name *
                <input className={styles.input} name="name" defaultValue={company.name} required />
              </label>
              <label className={styles.field}>
                Industry
                <input className={styles.input} name="industry" defaultValue={company.industry ?? ""} />
              </label>
              <label className={styles.field}>
                Website
                <input className={styles.input} name="website" defaultValue={company.website ?? ""} />
              </label>
              <label className={styles.field}>
                Email
                <input className={styles.input} name="email" type="email" defaultValue={company.email ?? ""} />
              </label>
              <label className={styles.field}>
                Phone
                <input className={styles.input} name="phone" defaultValue={company.phone ?? ""} />
              </label>
              <label className={styles.field}>
                Address
                <input className={styles.input} name="address" defaultValue={company.address ?? ""} />
              </label>
            </div>
            <label className={styles.field} style={{ marginBottom: 12 }}>
              Notes
              <textarea className={styles.textarea} name="notes" defaultValue={company.notes ?? ""} />
            </label>
            <button type="submit" className={styles.button}>
              Save changes
            </button>
          </form>
        </section>

        <section className={styles.panel}>
          <h2 style={{ marginTop: 0 }}>Contacts at this company</h2>
          {contacts.length === 0 ? (
            <p className={styles.muted}>No contacts linked yet. Add a contact and choose this company.</p>
          ) : (
            contacts.map((contact) => (
              <p key={contact.id} style={{ margin: "8px 0" }}>
                <Link href={`/control/crm/contacts/${contact.id}`} style={{ color: "#fff", fontWeight: 600 }}>
                  {contactName(contact)}
                </Link>{" "}
                <span className={styles.badge}>{contact.lifecycle_stage}</span>
                {contact.job_title && <span className={styles.muted}> · {contact.job_title}</span>}
              </p>
            ))
          )}

          <h3 style={{ marginBottom: 8 }}>Deals</h3>
          {deals.length === 0 ? (
            <p className={styles.muted}>No deals for this company yet.</p>
          ) : (
            deals.map((deal) => (
              <p key={deal.id} style={{ margin: "6px 0" }}>
                <Link href="/control/pipeline" style={{ color: "#fff", fontWeight: 600 }}>
                  {deal.title}
                </Link>{" "}
                <span className={styles.muted}>
                  {deal.currency} {Number(deal.value).toLocaleString()} · {deal.status}
                </span>
              </p>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
