import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Activity, type Contact, type Deal } from "@/types/control/crm";
import CrmHeader from "../../crm-header";
import { addContactNote, updateContact } from "../actions";
import styles from "../../crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;

type ContactRow = Contact & { companies: { id: string; name: string } | null };

export default async function ContactProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: contactData } = await supabase
    .from("contacts")
    .select("*, companies(id, name)")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!contactData) notFound();
  const contact = contactData as ContactRow;

  const [{ data: companies }, { data: activitiesData }, { data: dealsData }] =
    await Promise.all([
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name"),
      supabase
        .from("activities")
        .select("*")
        .eq("contact_id", id)
        .eq("workspace_id", context.workspace.id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("deals")
        .select("*")
        .eq("contact_id", id)
        .eq("workspace_id", context.workspace.id)
        .order("created_at", { ascending: false }),
    ]);

  const activities = (activitiesData ?? []) as Activity[];
  const deals = (dealsData ?? []) as Deal[];

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / CRM / Contact"
        title={contactName(contact)}
        subtitle={contact.companies ? `at ${contact.companies.name}` : "No company linked"}
      />

      <div className={styles.twoCol}>
        <section className={styles.panel}>
          <h2 style={{ marginTop: 0 }}>Details</h2>
          <form action={updateContact}>
            <input type="hidden" name="id" value={contact.id} />
            <div className={styles.formGrid}>
              <label className={styles.field}>
                First name *
                <input className={styles.input} name="first_name" defaultValue={contact.first_name} required />
              </label>
              <label className={styles.field}>
                Last name
                <input className={styles.input} name="last_name" defaultValue={contact.last_name ?? ""} />
              </label>
              <label className={styles.field}>
                Email
                <input className={styles.input} name="email" type="email" defaultValue={contact.email ?? ""} />
              </label>
              <label className={styles.field}>
                Phone
                <input className={styles.input} name="phone" defaultValue={contact.phone ?? ""} />
              </label>
              <label className={styles.field}>
                Job title
                <input className={styles.input} name="job_title" defaultValue={contact.job_title ?? ""} />
              </label>
              <label className={styles.field}>
                Company
                <select className={styles.select} name="company_id" defaultValue={contact.company_id ?? ""}>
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
                <select className={styles.select} name="lifecycle_stage" defaultValue={contact.lifecycle_stage}>
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                Source
                <input className={styles.input} name="source" defaultValue={contact.source ?? ""} />
              </label>
            </div>
            <label className={styles.field} style={{ marginBottom: 12 }}>
              Notes
              <textarea className={styles.textarea} name="notes" defaultValue={contact.notes ?? ""} />
            </label>
            <button type="submit" className={styles.button}>
              Save changes
            </button>
          </form>

          <h3 style={{ marginBottom: 8 }}>Deals</h3>
          {deals.length === 0 ? (
            <p className={styles.muted}>No deals for this contact yet. Create one from the Sales Pipeline.</p>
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

        <section className={styles.panel}>
          <h2 style={{ marginTop: 0 }}>Activity</h2>
          <form action={addContactNote} style={{ marginBottom: 18 }}>
            <input type="hidden" name="contact_id" value={contact.id} />
            <div className={styles.formGrid} style={{ gridTemplateColumns: "1fr" }}>
              <label className={styles.field}>
                Add a note
                <input className={styles.input} name="title" placeholder="Called, sent proposal, met on Zoom..." required />
              </label>
            </div>
            <label className={styles.field} style={{ marginBottom: 12 }}>
              Details
              <textarea className={styles.textarea} name="description" />
            </label>
            <button type="submit" className={styles.buttonSecondary}>
              Add note
            </button>
          </form>

          {activities.length === 0 ? (
            <p className={styles.muted}>No activity yet. Calls, emails, notes and follow ups will appear here.</p>
          ) : (
            <div className={styles.timeline}>
              {activities.map((activity) => (
                <div key={activity.id} className={styles.timelineItem}>
                  <strong>
                    {activity.title}{" "}
                    <span className={styles.badge}>{activity.activity_type}</span>
                  </strong>
                  <span>{new Date(activity.created_at).toLocaleString()}</span>
                  {activity.description && <p>{activity.description}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
