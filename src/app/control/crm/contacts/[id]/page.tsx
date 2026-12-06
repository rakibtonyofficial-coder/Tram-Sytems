import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Activity, type Contact, type Deal } from "@/types/control/crm";
import { addContactFollowUp, addContactNote, updateContact } from "../actions";
import styles from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;

type ContactRow = Contact & { companies: { id: string; name: string } | null };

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
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / CRM / Contact</p>
          <h1 className={styles.title}>{contactName(contact)}</h1>
          <p className={styles.subtitle}>
            {contact.companies
              ? `at ${contact.companies.name}`
              : "No company linked"}
            {contact.job_title ? ` · ${contact.job_title}` : ""}
          </p>
        </div>
        <div className={styles.headerActions}>
          <span className={stageBadgeClass(contact.lifecycle_stage)}>
            {contact.lifecycle_stage}
          </span>
        </div>
      </div>

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Details</h2>
          <p className={styles.panelHint}>
            Profile information for this contact.
          </p>
          <form action={updateContact} className={styles.form}>
            <input type="hidden" name="id" value={contact.id} />
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>First name *</span>
                <input
                  className={styles.input}
                  name="first_name"
                  defaultValue={contact.first_name}
                  required
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Last name</span>
                <input
                  className={styles.input}
                  name="last_name"
                  defaultValue={contact.last_name ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Email</span>
                <input
                  className={styles.input}
                  name="email"
                  type="email"
                  defaultValue={contact.email ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Phone</span>
                <input
                  className={styles.input}
                  name="phone"
                  defaultValue={contact.phone ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Job title</span>
                <input
                  className={styles.input}
                  name="job_title"
                  defaultValue={contact.job_title ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Company</span>
                <select
                  className={styles.select}
                  name="company_id"
                  defaultValue={contact.company_id ?? ""}
                >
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
                  defaultValue={contact.lifecycle_stage}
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
                  defaultValue={contact.source ?? ""}
                />
              </label>
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Notes</span>
              <textarea
                className={styles.textarea}
                name="notes"
                defaultValue={contact.notes ?? ""}
              />
            </label>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>

          <hr className={styles.divider} />

          <h3 className={styles.panelTitle}>Deals</h3>
          <p className={styles.panelHint}>
            Pipeline deals linked to this contact.
          </p>
          {deals.length === 0 ? (
            <p className={styles.cellMuted}>
              No deals for this contact yet. Create one from the Sales
              Pipeline.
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

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Activity</h2>
          <p className={styles.panelHint}>
            Calls, emails, notes and follow ups — the full story.
          </p>
          <form action={addContactNote} className={styles.form}>
            <input type="hidden" name="contact_id" value={contact.id} />
            <label className={styles.field}>
              <span className={styles.label}>Add a note</span>
              <input
                className={styles.input}
                name="title"
                placeholder="Called, sent proposal, met on Zoom..."
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Details</span>
              <textarea className={styles.textarea} name="description" />
            </label>
            <div>
              <button
                type="submit"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
              >
                Add note
              </button>
            </div>
          </form>

          <hr className={styles.divider} />

          <form action={addContactFollowUp} className={styles.form}>
            <input type="hidden" name="contact_id" value={contact.id} />
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Add follow-up</span>
                <input
                  className={styles.input}
                  name="title"
                  placeholder="Call back, send the proposal..."
                  required
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Due</span>
                <input
                  className={styles.input}
                  type="datetime-local"
                  name="due_at"
                  required
                />
              </label>
            </div>
            <div>
              <button
                type="submit"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
              >
                Add follow-up
              </button>
            </div>
          </form>

          <hr className={styles.divider} />

          {activities.length === 0 ? (
            <p className={styles.cellMuted}>
              No activity yet. Calls, emails, notes and follow ups will appear
              here.
            </p>
          ) : (
            <div>
              {activities.map((activity) => (
                <div
                  key={activity.id}
                  className={styles.listRow}
                  style={{ alignItems: "flex-start" }}
                >
                  <div>
                    <div className={styles.linkRow}>
                      <span className={styles.cellStrong}>
                        {activity.title}
                      </span>
                      <span
                        className={`${styles.badge} ${styles.badgePurple}`}
                      >
                        {activity.activity_type}
                      </span>
                    </div>
                    {activity.description && (
                      <p className={styles.cardMeta} style={{ marginTop: 4 }}>
                        {activity.description}
                      </p>
                    )}
                  </div>
                  <span className={styles.cellMuted}>
                    {new Date(activity.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
