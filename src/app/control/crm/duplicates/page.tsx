import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  findDuplicateGroups,
  type DuplicateGroup,
} from "@/lib/control/duplicates";
import { contactName, type Contact } from "@/types/control/crm";
import { mergeContacts } from "./actions";
import SubmitButton from "../../ui/submit-button";
import { CopyCheck } from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const CONTACT_CAP = 1000;

type ContactRow = Contact & {
  archived_at: string | null;
  companies: { name: string } | null;
};

const ERROR_MESSAGES: Record<string, string> = {
  "confirm-required":
    "Tick the confirmation box so the merge is a deliberate choice — nothing was merged.",
  "same-contact": "Pick two different contacts to merge.",
  "not-found": "One of those contacts is no longer in this workspace.",
  "already-archived": "That duplicate is already archived — nothing to merge.",
  "merge-failed":
    "The merge stopped partway. Records already moved stay moved; the duplicate was not archived. Try again, and if it keeps failing, note the step shown in the address bar.",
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

export default async function DuplicatesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; merged?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data } = await supabase
    .from("contacts")
    .select("*, companies(name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: true })
    .limit(CONTACT_CAP);

  const allContacts = (data ?? []) as ContactRow[];
  const activeContacts = allContacts.filter((contact) => !contact.archived_at);
  const groups = findDuplicateGroups(activeContacts);
  const duplicateCount = groups.reduce(
    (sum, group) => sum + group.members.length,
    0
  );

  let mergedName: string | null = null;
  if (params.merged) {
    const survivor = allContacts.find((contact) => contact.id === params.merged);
    if (survivor) mergedName = contactName(survivor);
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <CopyCheck size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Duplicates</h1>
        </div>
      </div>

      <p className={styles.summaryLine}>
        {groups.length === 0 ? (
          <>No likely duplicates found.</>
        ) : (
          <>
            <strong>{groups.length}</strong> likely duplicate group
            {groups.length === 1 ? "" : "s"} covering{" "}
            <strong>{duplicateCount}</strong> contacts — matched on the same
            email, phone number or full name.
          </>
        )}
      </p>

      {params.error && (
        <div className={styles.error}>
          {ERROR_MESSAGES[params.error] ?? "Something went wrong."}
        </div>
      )}
      {mergedName && (
        <div className={styles.notice}>
          Duplicate merged into{" "}
          <Link href={`/control/crm/contacts/${params.merged}`}>
            {mergedName}
          </Link>
          . The duplicate record was archived, not deleted, and everything
          linked to it now points at the surviving contact.
        </div>
      )}

      {allContacts.length >= CONTACT_CAP && (
        <div className={styles.notice}>
          Only the first {CONTACT_CAP} contacts were checked.
        </div>
      )}

      {groups.length === 0 ? (
        <div className={styles.emptyPlain}>
          <p className={styles.emptyPlainTitle}>All clear</p>
          <p className={styles.emptyPlainText}>
            No two active contacts in this workspace share an email address,
            phone number or full name. New duplicates will appear here as
            contacts are added and imported.
          </p>
        </div>
      ) : (
        groups.map((group, index) => (
          <DuplicateGroupCard key={index} group={group} />
        ))
      )}
    </main>
  );
}

function DuplicateGroupCard({
  group,
}: {
  group: DuplicateGroup<ContactRow>;
}) {
  const members = group.members;
  const defaultSurvivor = members[0];
  const defaultLoser = members[1] ?? members[0];
  return (
    <section className={styles.plainSection}>
      <h2 className={styles.plainSectionTitle}>
        Matched on {group.matchedOn.join(" + ")}
        {group.matchedOn.length === 1 && group.matchedOn[0] === "name"
          ? " — weakest signal, check before merging"
          : ""}
      </h2>
      <div>
        {members.map((member) => (
          <div key={member.id} className={styles.listRow}>
            <span>
              <Link
                href={`/control/crm/contacts/${member.id}`}
                style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}
              >
                {contactName(member)}
              </Link>
              <span className={styles.cellMuted}>
                {" "}
                · {member.email ?? "no email"} · {member.phone ?? "no phone"}
                {member.companies ? ` · ${member.companies.name}` : ""} ·
                since {new Date(member.created_at).toLocaleDateString()}
              </span>
            </span>
            <span className={stageBadgeClass(member.lifecycle_stage)}>
              {member.lifecycle_stage}
            </span>
          </div>
        ))}
      </div>

      <form
        action={mergeContacts}
        className={styles.form}
        style={{ marginTop: 14 }}
      >
        <div className={styles.formRow}>
          <label className={styles.field}>
            <span className={styles.label}>Keep this contact</span>
            <select
              className={styles.select}
              name="survivor_id"
              defaultValue={defaultSurvivor.id}
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {contactName(member)}
                  {member.email ? ` (${member.email})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Merge this one into it</span>
            <select
              className={styles.select}
              name="loser_id"
              defaultValue={defaultLoser.id}
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {contactName(member)}
                  {member.email ? ` (${member.email})` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className={styles.cellMuted}>
          Everything linked to the merged contact — deals, invoices,
          proposals, bookings, activities, form submissions, portal access
          and tags — moves to the kept contact, whose empty fields are
          filled from the duplicate. The duplicate is then archived, never
          deleted, and a note recording the merge is left on the kept
          contact.
        </p>
        <label
          className={styles.linkRow}
          style={{ alignItems: "center", gap: 8 }}
        >
          <input type="checkbox" name="confirm" value="yes" required />
          <span>
            I checked these records and want to merge them.
          </span>
        </label>
        <div>
          <SubmitButton label="Merge contacts" pendingLabel="Merging…" />
        </div>
      </form>
    </section>
  );
}
