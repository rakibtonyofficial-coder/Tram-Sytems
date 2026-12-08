import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import { evaluateSegment, SEGMENT_DISPLAY_LIMIT } from "../evaluate";
import { parseSegmentFilters, type Segment } from "../model";
import { updateSegmentInfo } from "../actions";
import FilterBuilder, { type BuilderOption } from "./filter-builder";
import { Building2, CircleDot, Mail, Phone, User } from "lucide-react";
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

export default async function SegmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;

  const { data: segmentData, error: segmentError } = await supabase
    .from("segments")
    .select("id, workspace_id, name, description, filters, created_by, created_at, updated_at")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (segmentError) {
    return (
      <main className={styles.page}>
        <div className={styles.pageHead}>
          <div className={styles.pageHeadMain}>
            <h1 className={styles.pageHeadTitle}>Segments</h1>
          </div>
        </div>
        <div className={styles.notice}>
          The segments table is not live on Supabase yet. Run the CRM depth
          migration (supabase/migrations/20261207001000_crm_depth.sql) in the
          Supabase SQL Editor, then reload this page.
        </div>
      </main>
    );
  }

  if (!segmentData) notFound();

  const segment = segmentData as Omit<Segment, "filters"> & {
    filters: unknown;
  };
  const filters = parseSegmentFilters(segment.filters);

  // Options for the filter builder (all degrade to empty lists) and the
  // live evaluation are independent of each other — run them together.
  // Only the profiles lookup chains off the member list.
  const [companyResult, memberResult, tagResult, evaluation] =
    await Promise.all([
      supabase
        .from("companies")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name")
        .limit(500),
      (async () => {
        const { data: memberRows } = await supabase
          .from("workspace_members")
          .select("user_id")
          .eq("workspace_id", context.workspace.id)
          .limit(200);
        const memberIds = (memberRows ?? []).map(
          (row) => row.user_id as string
        );
        const { data: profileRows } =
          memberIds.length > 0
            ? await supabase
                .from("profiles")
                .select("id, full_name")
                .in("id", memberIds)
            : { data: [] as Array<{ id: string; full_name: string | null }> };
        return { memberIds, profileRows };
      })(),
      supabase
        .from("tags")
        .select("id, name")
        .eq("workspace_id", context.workspace.id)
        .order("name")
        .limit(500),
      evaluateSegment(supabase, context.workspace.id, segment.filters),
    ]);

  const companies: BuilderOption[] = (companyResult.data ?? []).map(
    (company) => ({
      id: company.id as string,
      name: company.name as string,
    })
  );
  const companyNameById = new Map(companies.map((c) => [c.id, c.name]));

  const { memberIds, profileRows } = memberResult;
  const profileNameById = new Map(
    (profileRows ?? []).map((profile) => [
      profile.id as string,
      (profile.full_name as string | null) ?? "Team member",
    ])
  );
  const members: BuilderOption[] = memberIds.map((memberId) => ({
    id: memberId,
    name: profileNameById.get(memberId) ?? "Team member",
  }));

  const tags: BuilderOption[] = (tagResult.data ?? []).map((tag) => ({
    id: tag.id as string,
    name: tag.name as string,
  }));

  return (
    <main className={styles.page}>
      <div className={styles.docWrap}>
      <Link href="/control/crm/segments" className={styles.docBack}>
        ← All segments
      </Link>
      <h1 className={styles.docTitle} style={{ marginTop: 14 }}>
        {segment.name}
      </h1>
      <p className={styles.docSubtitle}>
        {segment.description ??
          "A saved audience that updates itself as contacts change."}
      </p>
      <div className={styles.docActions}>
        <Link
          href={`/control/crm/segments/${segment.id}/export`}
          className={styles.btnPrimary}
        >
          Export CSV
        </Link>
      </div>

      {query.error && (
        <div className={styles.error}>
          {query.error === "missing-name"
            ? "A segment needs a name."
            : query.error === "invalid-filters"
              ? "Those filters could not be understood. Check each condition and save again."
              : "Something went wrong saving. Please try again."}
        </div>
      )}

      <p className={styles.summaryLine}>
        <strong>{evaluation.error ? "—" : evaluation.total}</strong> matching
        contacts, evaluated live · <strong>{filters.conditions.length}</strong>{" "}
        condition{filters.conditions.length === 1 ? "" : "s"} combined with{" "}
        {filters.match === "any" ? "ANY (OR)" : "ALL (AND)"}
      </p>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Segment details</h2>
        <p className={styles.docSectionHint}>Name and describe this audience.</p>
        <form action={updateSegmentInfo} className={styles.form}>
          <input type="hidden" name="id" value={segment.id} />
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Name *</span>
              <input
                className={styles.input}
                name="name"
                defaultValue={segment.name}
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <input
                className={styles.input}
                name="description"
                defaultValue={segment.description ?? ""}
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Save details
            </button>
          </div>
        </form>
      </section>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Filter conditions</h2>
        <p className={styles.docSectionHint}>
          Contacts are matched again every time this page loads — segments are
          never stale snapshots. Archived contacts are always excluded.
        </p>
        <FilterBuilder
          segmentId={segment.id}
          initialFilters={filters}
          companies={companies}
          members={members}
          tags={tags}
        />
      </section>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Matching contacts</h2>
        <p className={styles.docSectionHint}>
          {evaluation.error
            ? "Matching contacts could not be evaluated right now."
            : evaluation.total === 0
              ? "No contacts match these conditions yet."
              : evaluation.total > evaluation.contacts.length
                ? `Showing the ${SEGMENT_DISPLAY_LIMIT} most recent of ${evaluation.total} matching contacts. Export the CSV for the full list.`
                : `${evaluation.total} contact${evaluation.total === 1 ? "" : "s"} in this segment.`}
        </p>
        {evaluation.contacts.length > 0 && (
          <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
              <colgroup>
                <col style={{ minWidth: 180 }} />
                <col style={{ minWidth: 190 }} />
                <col style={{ minWidth: 130 }} />
                <col style={{ minWidth: 110 }} />
                <col style={{ minWidth: 150 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <span className={styles.dbTh}>
                      <User size={13} /> Name
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Mail size={13} /> Email
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Phone size={13} /> Phone
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <CircleDot size={13} /> Stage
                    </span>
                  </th>
                  <th>
                    <span className={styles.dbTh}>
                      <Building2 size={13} /> Company
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {evaluation.contacts.map((contact) => (
                  <tr key={contact.id}>
                    <td>
                      <Link href={`/control/crm/contacts/${contact.id}`}>
                        {contactName(contact)}
                      </Link>
                    </td>
                    <td className={styles.cellMuted}>{contact.email ?? "—"}</td>
                    <td className={styles.cellMuted}>{contact.phone ?? "—"}</td>
                    <td>
                      <span className={stageBadgeClass(contact.lifecycle_stage)}>
                        {contact.lifecycle_stage}
                      </span>
                    </td>
                    <td>
                      {contact.company_id
                        ? (companyNameById.get(contact.company_id) ?? "—")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>
    </main>
  );
}
