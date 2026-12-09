import { getWorkspaceContext } from "@/lib/control/workspace";
import { scoreLead } from "@/lib/control/lead-score";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import { CrmNotReadyNotice } from "../crm-header";
import { createContact, importContacts } from "./actions";
import ContactsTable, { type ContactTableRow, type TagOption } from "./contacts-table";
import type { ContactDepth } from "./types";
import SubmitButton from "../../ui/submit-button";
import { Users } from "lucide-react";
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

  // On the common unfiltered-by-tag path, fetch contacts alongside tags
  // and companies. A tag-specific query waits only for its tag-link lookup.
  const [tagResult, companyResult, tagFilterResult, initialContactsResult] =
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
      tagFilter
        ? supabase
            .from("contact_tags")
            .select("contact_id")
            .eq("workspace_id", context.workspace.id)
            .eq("tag_id", tagFilter)
        : Promise.resolve(null),
      tagFilter ? Promise.resolve(null) : query,
    ]);

  const tagsReady = !tagResult.error;
  const allTags = (tagResult.data ?? []) as TagOption[];
  const companies = companyResult.data;

  if (tagFilter && tagsReady) {
    const tagContactIds = (tagFilterResult?.data ?? []).map(
      (link) => link.contact_id as string,
    );
    query = query.in("id", tagContactIds);
  }

  const contactsResult = initialContactsResult ?? (await query);
  let { data, error } = contactsResult;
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

  // Reuse the tag records already loaded for the filter menu. Fetch
  // contact-tag links and owner profiles together; there is no need for
  // a second tags-table round trip.
  const tagsByContact = new Map<string, TagOption[]>();
  const ownerIds = Array.from(
    new Set(
      contacts
        .map((contact) => contact.assigned_to)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [contactTagResult, ownerResult] = await Promise.all([
    tagsReady && contacts.length > 0
      ? supabase
          .from("contact_tags")
          .select("contact_id, tag_id")
          .eq("workspace_id", context.workspace.id)
          .in("contact_id", contacts.map((contact) => contact.id))
      : Promise.resolve({ data: [] as { contact_id: string; tag_id: string }[] }),
    ownerIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", ownerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
  ]);

  const tagById = new Map(allTags.map((tag) => [tag.id, tag]));
  for (const link of contactTagResult.data ?? []) {
    const tag = tagById.get(link.tag_id);
    if (!tag) continue;
    const list = tagsByContact.get(link.contact_id) ?? [];
    list.push(tag);
    tagsByContact.set(link.contact_id, list);
  }

  // Defensive: a failed profile lookup leaves the drawer showing
  // "Team member" rather than blocking the contacts page.
  const ownerNames = new Map<string, string>();
  for (const profile of ownerResult.data ?? []) {
    ownerNames.set(
      profile.id,
      profile.full_name?.trim() || "Team member",
    );
  }

  // --- Computed lead-score signals (batched for the whole page) -----
  // Two extra queries cover every contact on screen: activity rollups
  // and deal rollups, aggregated in memory — never one query per row.
  const scoreContactIds = contacts.map((contact) => contact.id);
  const [scoreActivityResult, scoreDealResult] = await Promise.all([
    scoreContactIds.length > 0
      ? supabase
          .from("activities")
          .select("contact_id, activity_type, completed_at, created_at")
          .eq("workspace_id", context.workspace.id)
          .in("contact_id", scoreContactIds)
          .order("created_at", { ascending: false })
          .limit(2000)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    scoreContactIds.length > 0
      ? supabase
          .from("deals")
          .select("contact_id, status, value")
          .eq("workspace_id", context.workspace.id)
          .in("contact_id", scoreContactIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  type ScoreSignals = {
    activityCount: number;
    hasOpenFollowUp: boolean;
    lastActivityAt: string | null;
    openDealCount: number;
    openDealValueMajor: number;
    wonDealCount: number;
  };
  const emptySignals = (): ScoreSignals => ({
    activityCount: 0,
    hasOpenFollowUp: false,
    lastActivityAt: null,
    openDealCount: 0,
    openDealValueMajor: 0,
    wonDealCount: 0,
  });
  const signalsByContact = new Map<string, ScoreSignals>();
  const signalsFor = (contactId: string): ScoreSignals => {
    const existing = signalsByContact.get(contactId);
    if (existing) return existing;
    const created = emptySignals();
    signalsByContact.set(contactId, created);
    return created;
  };
  for (const row of scoreActivityResult.data ?? []) {
    const contactId = row.contact_id as string | null;
    if (!contactId) continue;
    const signals = signalsFor(contactId);
    signals.activityCount += 1;
    if (!signals.lastActivityAt) {
      signals.lastActivityAt = (row.created_at as string | null) ?? null;
    }
    if (row.activity_type === "follow_up" && !row.completed_at) {
      signals.hasOpenFollowUp = true;
    }
  }
  for (const row of scoreDealResult.data ?? []) {
    const contactId = row.contact_id as string | null;
    if (!contactId) continue;
    const signals = signalsFor(contactId);
    if (row.status === "open") {
      signals.openDealCount += 1;
      signals.openDealValueMajor += Number(row.value ?? 0);
    } else if (row.status === "won") {
      signals.wonDealCount += 1;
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
    computedScore: scoreLead({
      email: contact.email,
      phone: contact.phone,
      companyId: contact.company_id,
      source: contact.source,
      jobTitle: contact.job_title,
      lastContactedAt: contact.last_contacted_at,
      budget:
        contact.budget !== null && contact.budget !== undefined
          ? Number(contact.budget)
          : null,
      ...(signalsByContact.get(contact.id) ?? emptySignals()),
    }).score,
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
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <Users size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Contacts</h1>
        </div>
        <a href="#add-contact" className={styles.btnPrimary}>
          Add contact
        </a>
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

      <p className={styles.summaryLine}>
        <strong>{contacts.length}</strong> contact
        {contacts.length === 1 ? "" : "s"} in view ·{" "}
        <strong>{leadCount}</strong> leads · <strong>{customerCount}</strong>{" "}
        customers · <strong>{(companies ?? []).length}</strong> companies
        available to link
      </p>

      <div>
        <div className={styles.toolbar}>
        <form method="get" className={styles.toolbar} style={{ flex: 1 }}>
          <input
            className={`${styles.quietInput} ${styles.grow}`}
            name="q"
            placeholder="Search name, email, phone..."
            defaultValue={params.q ?? ""}
          />
          <select
            className={styles.quietSelect}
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
          <select className={styles.quietSelect} name="view" defaultValue={view}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
          <select
            className={styles.quietSelect}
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
          <button type="submit" className={styles.btnQuiet}>
            Filter
          </button>
        </form>
        <form method="get" action="/control/crm/contacts/export">
          <button type="submit" className={styles.btnQuiet}>
            Export CSV
          </button>
        </form>
        </div>

        <div style={{ height: 10 }} />

        {contacts.length === 0 && !error ? (
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainTitle}>
              {hasFilters ? "No contacts match" : "No contacts yet"}
            </p>
            <p className={styles.emptyPlainText}>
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
      </div>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Import contacts from CSV</h2>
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

      <section
        className={styles.plainSection}
        id="add-contact"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Add a contact</h2>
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
            <SubmitButton label="Add contact" />
          </div>
        </form>
      </section>
    </main>
  );
}
