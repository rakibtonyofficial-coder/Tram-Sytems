import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { loadContactTimeline } from "@/lib/control/relationship-timeline";
import { leadScoreBand, scoreLead } from "@/lib/control/lead-score";
import { createClient } from "@/lib/supabase/server";
import RelationshipTimeline from "../../relationship-timeline";
import { contactName, type Activity, type Deal } from "@/types/control/crm";
import { addContactFollowUp, addContactNote, updateContact } from "../actions";
import {
  archiveContact,
  attachTag,
  createTagAndAttach,
  detachTag,
  logContacted,
  restoreContact,
} from "./actions";
import {
  TAG_COLORS,
  socialValue,
  type ContactDepth,
  type Tag,
  type TagColor,
} from "../types";
import {
  Briefcase,
  Building2,
  CalendarDays,
  CircleDot,
  Clock,
  Compass,
  Mail,
  Phone,
  Tag as TagIcon,
} from "lucide-react";
import styles from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const STAGES = ["lead", "prospect", "customer", "partner", "inactive"] as const;

type ContactRow = ContactDepth & {
  companies: { id: string; name: string } | null;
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

function tagBadgeClass(color: TagColor): string {
  switch (color) {
    case "green":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "amber":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "red":
      return `${styles.badge} ${styles.badgeRed}`;
    case "purple":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString();
}

export default async function ContactProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error: pageError } = await searchParams;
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
  const isArchived = Boolean(contact.archived_at);

  const [
    { data: companies },
    { data: activitiesData },
    { data: dealsData },
    contactTagsResult,
    allTagsResult,
    timeline,
  ] = await Promise.all([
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
    supabase
      .from("contact_tags")
      .select("tag_id, tags(id, name, color)")
      .eq("contact_id", id)
      .eq("workspace_id", context.workspace.id),
    supabase
      .from("tags")
      .select("id, name, color")
      .eq("workspace_id", context.workspace.id)
      .order("name"),
    loadContactTimeline(supabase, context.workspace.id, contactData),
  ]);

  const activities = (activitiesData ?? []) as Activity[];
  const deals = (dealsData ?? []) as Deal[];

  // Computed lead score (rule-based, on read — see lead-score.ts).
  // Signals come from rows this page already loaded; the activity
  // list is capped at 50, far above the scoring tiers.
  const openDeals = deals.filter((deal) => deal.status === "open");
  const leadScore = scoreLead({
    email: contact.email,
    phone: contact.phone,
    companyId: contact.company_id,
    source: contact.source,
    jobTitle: contact.job_title,
    activityCount: activities.length,
    hasOpenFollowUp: activities.some(
      (activity) =>
        activity.activity_type === "follow_up" && !activity.completed_at
    ),
    lastActivityAt: activities[0]?.created_at ?? null,
    lastContactedAt: contact.last_contacted_at,
    openDealCount: openDeals.length,
    openDealValueMajor: openDeals.reduce(
      (sum, deal) => sum + Number(deal.value),
      0
    ),
    wonDealCount: deals.filter((deal) => deal.status === "won").length,
    budget: contact.budget !== null && contact.budget !== undefined
      ? Number(contact.budget)
      : null,
  });
  const leadScoreBadge =
    leadScoreBand(leadScore.score) === "hot"
      ? `${styles.badge} ${styles.badgeGreen}`
      : leadScoreBand(leadScore.score) === "warm"
        ? `${styles.badge} ${styles.badgeAmber}`
        : styles.badge;

  // Tags degrade gracefully until the CRM-depth migration is live.
  const tagsReady = !contactTagsResult.error && !allTagsResult.error;
  type TagLite = Pick<Tag, "id" | "name" | "color">;
  const contactTags: TagLite[] = tagsReady
    ? ((contactTagsResult.data ?? [])
        .map(
          (row) => (row as unknown as { tags: TagLite | null }).tags
        )
        .filter((tag): tag is TagLite => Boolean(tag)) as TagLite[])
    : [];
  const allTags = tagsReady
    ? ((allTagsResult.data ?? []) as Pick<Tag, "id" | "name" | "color">[])
    : [];
  const attachedTagIds = new Set(contactTags.map((tag) => tag.id));
  const availableTags = allTags.filter((tag) => !attachedTagIds.has(tag.id));

  const isLead = contact.lifecycle_stage === "lead";

  const initials =
    `${contact.first_name?.[0] ?? ""}${contact.last_name?.[0] ?? ""}`.toUpperCase() ||
    "?";

  return (
    <main className={styles.page}>
      <div className={styles.docWrap}>
      <Link href="/control/crm/contacts" className={styles.docBack}>
        ← All contacts
      </Link>
      <div className={styles.docIconSlot}>{initials}</div>
      <h1 className={styles.docTitle}>{contactName(contact)}</h1>
      <p className={styles.docSubtitle}>
        {contact.companies
          ? `at ${contact.companies.name}`
          : "No company linked"}
        {contact.job_title ? ` · ${contact.job_title}` : ""}
      </p>
      <div className={styles.docActions}>
        <span className={stageBadgeClass(contact.lifecycle_stage)}>
          {contact.lifecycle_stage}
        </span>
        {isArchived && <span className={styles.badge}>Archived</span>}
        {isArchived ? (
          <form action={restoreContact}>
            <input type="hidden" name="contact_id" value={contact.id} />
            <button type="submit" className={styles.btnQuiet}>
              Restore
            </button>
          </form>
        ) : (
          <form action={archiveContact}>
            <input type="hidden" name="contact_id" value={contact.id} />
            <button type="submit" className={styles.btnQuiet}>
              Archive
            </button>
          </form>
        )}
      </div>

      {pageError && (
        <div className={styles.error}>
          Something went wrong with that action. Please try again.
        </div>
      )}
      {isArchived && (
        <div className={styles.notice}>
          This contact is archived — it is hidden from the active contacts
          list. Restore it to bring it back.
        </div>
      )}

      <div className={styles.propList}>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <CircleDot size={15} /> Stage
          </span>
          <span className={styles.propValue}>
            <span className={stageBadgeClass(contact.lifecycle_stage)}>
              {contact.lifecycle_stage}
            </span>
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Building2 size={15} /> Company
          </span>
          <span className={styles.propValue}>
            {contact.companies ? (
              <Link href={`/control/crm/companies/${contact.companies.id}`}>
                {contact.companies.name}
              </Link>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Mail size={15} /> Email
          </span>
          <span className={styles.propValue}>
            {contact.email ? (
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Phone size={15} /> Phone
          </span>
          <span className={styles.propValue}>
            {contact.phone ? (
              <a href={`tel:${contact.phone}`}>{contact.phone}</a>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Briefcase size={15} /> Job title
          </span>
          <span className={styles.propValue}>
            {contact.job_title ?? (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Compass size={15} /> Source
          </span>
          <span className={styles.propValue}>
            {contact.source ?? <span className={styles.propMuted}>Empty</span>}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <TagIcon size={15} /> Tags
          </span>
          <span className={styles.propValue}>
            {contactTags.length === 0 ? (
              <span className={styles.propMuted}>Empty</span>
            ) : (
              <span className={styles.linkRow} style={{ flexWrap: "wrap" }}>
                {contactTags.map((tag) => (
                  <span key={tag.id} className={tagBadgeClass(tag.color)}>
                    {tag.name}
                  </span>
                ))}
              </span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Clock size={15} /> Last contacted
          </span>
          <span className={styles.propValue}>
            <span className={styles.linkRow}>
              <span>{formatDate(contact.last_contacted_at)}</span>
              <form action={logContacted}>
                <input type="hidden" name="contact_id" value={contact.id} />
                <button type="submit" className={styles.btnQuiet}>
                  Log contact
                </button>
              </form>
            </span>
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <CalendarDays size={15} /> Contact since
          </span>
          <span className={styles.propValue}>
            {formatDate(contact.created_at)}
          </span>
        </div>
      </div>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Details</h2>
          <p className={styles.docSectionHint}>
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
                <span className={styles.label}>Secondary phone</span>
                <input
                  className={styles.input}
                  name="secondary_phone"
                  defaultValue={contact.secondary_phone ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Department</span>
                <input
                  className={styles.input}
                  name="department"
                  defaultValue={contact.department ?? ""}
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
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Website</span>
                <input
                  className={styles.input}
                  name="website"
                  defaultValue={contact.website ?? ""}
                  placeholder="https://..."
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Address</span>
                <input
                  className={styles.input}
                  name="address"
                  defaultValue={contact.address ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>City</span>
                <input
                  className={styles.input}
                  name="city"
                  defaultValue={contact.city ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Country</span>
                <input
                  className={styles.input}
                  name="country"
                  defaultValue={contact.country ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>LinkedIn</span>
                <input
                  className={styles.input}
                  name="social_linkedin"
                  defaultValue={socialValue(contact, "linkedin")}
                  placeholder="https://linkedin.com/in/..."
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Facebook</span>
                <input
                  className={styles.input}
                  name="social_facebook"
                  defaultValue={socialValue(contact, "facebook")}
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
                  defaultValue={socialValue(contact, "instagram")}
                  placeholder="https://instagram.com/..."
                />
              </label>
              <span />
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

        </section>

          {isLead && (
            <section className={styles.docSection}>
              <h3 className={styles.docSectionTitle}>Lead details</h3>
              <p className={styles.docSectionHint}>
                Qualification fields — edited on the Leads page.
              </p>
              <div className={styles.listRow}>
                <span className={styles.cellMuted}>Lead status</span>
                <span className={styles.cellStrong}>
                  {contact.lead_status ?? "—"}
                </span>
              </div>
              <div className={styles.listRow}>
                <span className={styles.cellMuted}>Lead score (manual)</span>
                <span className={styles.cellStrong}>
                  {contact.lead_score ?? "—"}
                </span>
              </div>
              <div className={styles.listRow}>
                <span className={styles.cellMuted}>Budget</span>
                <span className={styles.cellStrong}>
                  {contact.budget !== null && contact.budget !== undefined
                    ? Number(contact.budget).toLocaleString()
                    : "—"}
                </span>
              </div>
              <div className={styles.listRow}>
                <span className={styles.cellMuted}>Expected timeline</span>
                <span className={styles.cellStrong}>
                  {contact.expected_timeline ?? "—"}
                </span>
              </div>
              {contact.requirements && (
                <div className={styles.listRow}>
                  <span className={styles.cellMuted}>Requirements</span>
                  <span className={styles.cellStrong}>
                    {contact.requirements}
                  </span>
                </div>
              )}
            </section>
          )}

        <section className={styles.docSection}>
          <h3 className={styles.docSectionTitle}>Lead score</h3>
          <p className={styles.docSectionHint}>
            Computed from this contact&apos;s real profile, activity and
            deals — it updates itself as the data changes. The manual
            score above is a separate, hand-set value.
          </p>
          <div className={styles.listRow}>
            <span className={leadScoreBadge} style={{ fontSize: 13 }}>
              {leadScore.score} / 100
            </span>
            <span className={styles.cellMuted}>
              {leadScore.reasons.length === 0
                ? "No scoring signals yet — add an email, phone or activity to start."
                : leadScore.reasons
                    .slice(0, 3)
                    .map((reason) => `${reason.label} (+${reason.points})`)
                    .join(" · ")}
            </span>
          </div>
          {leadScore.reasons.length > 3 && (
            <p className={styles.cellMuted} style={{ marginTop: 6 }}>
              Also counting:{" "}
              {leadScore.reasons
                .slice(3)
                .map((reason) => `${reason.label} (+${reason.points})`)
                .join(" · ")}
            </p>
          )}
        </section>

        <section className={styles.docSection}>
          <h3 className={styles.docSectionTitle}>Deals</h3>
          <p className={styles.docSectionHint}>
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

          <section className={styles.docSection}>
            <h2 className={styles.docSectionTitle}>Tags</h2>
            <p className={styles.docSectionHint}>
              Labels for segmenting and filtering this contact.
            </p>
            {!tagsReady ? (
              <p className={styles.cellMuted}>
                Tags arrive with the CRM depth migration — run
                20261207001000_crm_depth.sql in the Supabase SQL Editor to
                enable them.
              </p>
            ) : (
              <>
                {contactTags.length === 0 ? (
                  <p className={styles.cellMuted}>No tags yet.</p>
                ) : (
                  <div
                    className={styles.linkRow}
                    style={{ flexWrap: "wrap", marginBottom: 14 }}
                  >
                    {contactTags.map((tag) => (
                      <form
                        key={tag.id}
                        action={detachTag}
                        style={{ display: "inline-flex" }}
                      >
                        <input
                          type="hidden"
                          name="contact_id"
                          value={contact.id}
                        />
                        <input type="hidden" name="tag_id" value={tag.id} />
                        <button
                          type="submit"
                          className={tagBadgeClass(tag.color)}
                          title={`Remove ${tag.name}`}
                          style={{ cursor: "pointer" }}
                        >
                          {tag.name} ×
                        </button>
                      </form>
                    ))}
                  </div>
                )}

                {availableTags.length > 0 && (
                  <form action={attachTag} className={styles.toolbar}>
                    <input
                      type="hidden"
                      name="contact_id"
                      value={contact.id}
                    />
                    <select
                      className={`${styles.select} ${styles.grow}`}
                      name="tag_id"
                      defaultValue={availableTags[0].id}
                    >
                      {availableTags.map((tag) => (
                        <option key={tag.id} value={tag.id}>
                          {tag.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className={`${styles.btnGhost} ${styles.btnSmall}`}
                    >
                      Add tag
                    </button>
                  </form>
                )}

                <div style={{ height: 12 }} />

                <form action={createTagAndAttach} className={styles.toolbar}>
                  <input type="hidden" name="contact_id" value={contact.id} />
                  <input
                    className={`${styles.input} ${styles.grow}`}
                    name="tag_name"
                    placeholder="Or create a new tag..."
                    required
                  />
                  <select
                    className={styles.select}
                    name="tag_color"
                    defaultValue="purple"
                  >
                    {TAG_COLORS.map((color) => (
                      <option key={color} value={color}>
                        {color}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                  >
                    Create &amp; add
                  </button>
                </form>
              </>
            )}
          </section>

          <section className={styles.docSection}>
            <h2 className={styles.docSectionTitle}>Timeline</h2>
            <p className={styles.docSectionHint}>
              Everything that happened with this contact in one feed —
              notes, calls and follow-ups, deals, invoices and payments,
              bookings, form submissions and automations.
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

            <form
              action={addContactFollowUp}
              className={styles.form}
              id="followup"
            >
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

            <RelationshipTimeline
              result={timeline}
              emptyText="Nothing yet. Notes, deals, invoices, bookings and form submissions will appear here as they happen."
            />
          </section>
      </div>
    </main>
  );
}
