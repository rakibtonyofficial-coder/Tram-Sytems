import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import { CrmNotReadyNotice } from "../crm-header";
import { createContact, importContacts } from "./actions";
import ContactsTable, { type ContactTableRow, type TagOption } from "./contacts-table";
import type { ContactDepth, Tag } from "./types";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;
const VIEWS = ["active", "archived", "all"] as const;

type ContactRow = ContactDepth & {
  companies: { name: string } | null;
};

const ERROR_MESSAGES: Record<string, string> = {
  "create-failed":
    "Something went wrong saving that contact. Please check the fields and try again.",
  "missing-name": "A first name is required to add a contact.",
  "import-failed":
    "That CSV could not be imported. Check the file has a header row with a First name column and try again.",
};

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    stage?: string;
    view?: string;
    tag?: string;
    error?: string;
    imported?: string;
    skipped?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const view = (VIEWS as readonly string[]).includes(params.view ?? "")
    ? (params.view as (typeof VIEWS)[number])
    : "active";
  const tagFilter =
    params.tag && params.tag.length > 0 ? params.tag : null;

  // Workspace tags (toolbar filter, bulk actions) and the company list
  // for the add-contact form are independent — fetch them together.
  // Missing tags table → the CRM-depth migration is not live yet;
  // degrade to "no tags".
  const [{ data: tagData, error: tagError }, { data: companies }] =
    await Promise.all([
      supabase
        .from("tags")
        .select("id, name, color")
        .eq("workspace_id", context.workspace.id)
        .order("name"),
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name"),
    ]);
  const tagsReady = !tagError;
  const allTags = (tagData ?? []) as TagOption[];

  // Resolve the tag filter to contact ids first.
  let tagContactIds: string[] | null = null;
  if (tagFilter && tagsReady) {
    const { data: links } = await supabase
      .from("contact_tags")
      .select("contact_id")
      .eq("workspace_id", context.workspace.id)
      .eq("tag_id", tagFilter);
    tagContactIds = (links ?? []).map((link) => link.contact_id as string);
  }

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

  if (view === "active") query = query.is("archived_at", null);
  if (view === "archived") query = query.not("archived_at", "is", null);
  if (tagContactIds !== null) query = query.in("id", tagContactIds);

  let { data, error } = await query;
  let depthReady = tagsReady && !error;

  if (error) {
    // Depth columns (archived_at) not live yet — retry without the
    // depth-dependent filters so the list keeps working, and surface
    // the not-live notice below.
    let legacyQuery = supabase
      .from("contacts")
      .select("*, companies(name)")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(200);

    if (params.stage && (STAGES as readonly string[]).includes(params.stage)) {
      legacyQuery = legacyQuery.eq("lifecycle_stage", params.stage);
    }
    if (params.q) {
      const term = `%${params.q}%`;
      legacyQuery = legacyQuery.or(
        `first_name.ilike.${term},last_name.ilike.${term},email.ilike.${term},phone.ilike.${term}`
      );
    }

    const retry = await legacyQuery;
    data = retry.data;
    error = retry.error;
    depthReady = false;
  }

  const contacts = (data ?? []) as ContactRow[];

  // Tags for the listed contacts, loaded in batch.
  const tagsByContact = new Map<string, Tag[]>();
  if (tagsReady && contacts.length > 0) {
    const { data: links } = await supabase
      .from("contact_tags")
      .select("contact_id, tag_id")
      .eq("workspace_id", context.workspace.id)
      .in(
        "contact_id",
        contacts.map((contact) => contact.id)
      );

    const tagById = new Map<string, Tag>();
    if (links && links.length > 0) {
      const tagIds = [...new Set(links.map((link) => link.tag_id as string))];
      const { data: tagRows } = await supabase
        .from("tags")
        .select("*")
        .eq("workspace_id", context.workspace.id)
        .in("id", tagIds);
      for (const tag of (tagRows ?? []) as Tag[]) {
        tagById.set(tag.id, tag);
      }
      for (const link of links) {
        const tag = tagById.get(link.tag_id as string);
        if (!tag) continue;
        const list = tagsByContact.get(link.contact_id as string) ?? [];
        list.push(tag);
        tagsByContact.set(link.contact_id as string, list);
      }
    }
  }

  // Owner names for the quick-view drawer (profiles lookup, same
  // pattern as the Leads page). Defensive: a failed lookup just leaves
  // the drawer showing "Team member".
  const ownerIds = Array.from(
    new Set(
      contacts
        .map((contact) => contact.assigned_to)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const ownerNames = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", ownerIds);
    for (const profile of (profileRows ?? []) as {
      id: string;
      full_name: string | null;
    }[]) {
      ownerNames.set(
        profile.id,
        profile.full_name?.trim() || "Team member",
      );
    }
  }

  const leadCount = contacts.filter((c) => c.lifecycle_stage === "lead").length;
  const customerCount = contacts.filter(
    (c) => c.lifecycle_stage === "customer"
  ).length;

  const tableRows: ContactTableRow[] = contacts.map((contact) => ({
    id: contact.id,
    name: contactName(contact),
    jobTitle: contact.job_title,
    companyName: contact.companies?.name ?? null,
    stage: contact.lifecycle_stage,
    email: contact.email,
    phone: contact.phone,
    source: contact.source,
    archived: Boolean(contact.archived_at),
    leadStatus: contact.lead_status ?? null,
    leadScore: contact.lead_score ?? null,
    ownerName: contact.assigned_to
      ? (ownerNames.get(contact.assigned_to) ?? "Team member")
      : null,
    createdAt: contact.created_at,
    tags: (tagsByContact.get(contact.id) ?? []).map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
    })),
  }));

  const hasFilters = Boolean(
    params.q || params.stage || tagFilter || view !== "active"
  );
  const importDone = params.imported !== undefined;

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / CRM</p>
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

      {(error || !depthReady) && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}
      {importDone && (
        <div className={styles.notice}>
          Import finished — {params.imported ?? "0"} contact
          {params.imported === "1" ? "" : "s"} added, {params.skipped ?? "0"}{" "}
          row{(params.skipped ?? "0") === "1" ? "" : "s"} skipped (missing a
          first name, duplicate email, or beyond the 500-row limit).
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
        <div className={styles.toolbar}>
        <form method="get" className={styles.toolbar} style={{ flex: 1 }}>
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
          <select className={styles.select} name="view" defaultValue={view}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
          <select
            className={styles.select}
            name="tag"
            defaultValue={tagFilter ?? ""}
          >
            <option value="">All tags</option>
            {allTags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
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
        <form method="get" action="/control/crm/contacts/export">
          <button
            type="submit"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Export CSV
          </button>
        </form>
        </div>

        <div style={{ height: 18 }} />

        {contacts.length === 0 && !error ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>
              {hasFilters ? "No contacts match" : "No contacts yet"}
            </p>
            <p className={styles.emptyText}>
              {hasFilters
                ? "Try a different search, stage, tag or view — or clear the filters to see everyone."
                : "Add your first contact below — every lead, prospect and client lives here."}
            </p>
          </div>
        ) : (
          contacts.length > 0 && (
            <ContactsTable rows={tableRows} bulkTags={allTags} />
          )
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Import contacts from CSV</h2>
        <p className={styles.panelHint}>
          Upload a .csv with a header row — First name, Last name, Email,
          Phone, Company, Job title, Source, Stage. Company names are matched
          to existing companies (never created), rows without a first name or
          with an email that already exists here are skipped, and imports are
          capped at 500 rows.
        </p>
        <form action={importContacts} className={styles.toolbar}>
          <input
            className={`${styles.input} ${styles.grow}`}
            type="file"
            name="file"
            accept=".csv,text/csv"
            required
          />
          <button type="submit" className={styles.btnPrimary}>
            Import CSV
          </button>
        </form>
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
              <span className={styles.label}>Secondary phone</span>
              <input className={styles.input} name="secondary_phone" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Department</span>
              <input className={styles.input} name="department" />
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
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Website</span>
              <input
                className={styles.input}
                name="website"
                placeholder="https://..."
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Address</span>
              <input className={styles.input} name="address" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>City</span>
              <input className={styles.input} name="city" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Country</span>
              <input className={styles.input} name="country" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>LinkedIn</span>
              <input
                className={styles.input}
                name="social_linkedin"
                placeholder="https://linkedin.com/in/..."
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Facebook</span>
              <input
                className={styles.input}
                name="social_facebook"
                placeholder="https://facebook.com/..."
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Instagram</span>
              <input
                className={styles.input}
                name="social_instagram"
                placeholder="https://instagram.com/..."
              />
            </label>
            <span />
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
