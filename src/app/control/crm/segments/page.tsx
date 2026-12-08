import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { evaluateSegment } from "./evaluate";
import { parseSegmentFilters, type Segment } from "./model";
import { createSegment, deleteSegment } from "./actions";
import { CalendarDays, ListFilter, PieChart, Users } from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Sizes are evaluated live for at most this many segments per render.
const MAX_EVALUATED = 20;

function SegmentsNotReadyNotice() {
  return (
    <div className={styles.notice}>
      The segments table is not live on Supabase yet. Run the CRM depth
      migration (supabase/migrations/20261207001000_crm_depth.sql) in the
      Supabase SQL Editor, then reload this page.
    </div>
  );
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

type SegmentRow = Omit<Segment, "filters"> & { filters: unknown };

export default async function SegmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("segments")
    .select("id, workspace_id, name, description, filters, created_by, created_at, updated_at")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const segments = (data ?? []) as SegmentRow[];

  // Live segment sizes: evaluate each segment's filters against the
  // current contacts so the number is never stale.
  const sizes = new Map<string, number | null>();
  if (!error) {
    for (const segment of segments.slice(0, MAX_EVALUATED)) {
      const result = await evaluateSegment(
        supabase,
        context.workspace.id,
        segment.filters,
        { limit: 1 }
      );
      sizes.set(segment.id, result.error ? null : result.total);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <PieChart size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Segments</h1>
        </div>
        <a href="#create-segment" className={styles.btnPrimary}>
          Create segment
        </a>
      </div>

      {error && <SegmentsNotReadyNotice />}
      {params.error && (
        <div className={styles.error}>
          {params.error === "missing-name"
            ? "A segment needs a name before it can be created."
            : params.error === "delete-failed"
              ? "That segment could not be deleted. You may not have permission to remove it."
              : "Something went wrong saving that segment. Please check the fields and try again."}
        </div>
      )}

      {!error && (
        <div>
          {segments.length === 0 ? (
            <div className={styles.emptyPlain}>
              <p className={styles.emptyPlainTitle}>No segments yet</p>
              <p className={styles.emptyPlainText}>
                Create your first segment below — for example, customers with
                no recent activity, or every lead from one source.
              </p>
            </div>
          ) : (
            <div className={styles.dbWrap}>
              <table className={styles.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 220 }} />
                  <col style={{ minWidth: 220 }} />
                  <col style={{ minWidth: 130 }} />
                  <col style={{ minWidth: 120 }} />
                  <col style={{ minWidth: 150 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={styles.dbTh}>
                        <PieChart size={13} /> Name
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <ListFilter size={13} /> Conditions
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <Users size={13} /> Matching contacts
                      </span>
                    </th>
                    <th>
                      <span className={styles.dbTh}>
                        <CalendarDays size={13} /> Created
                      </span>
                    </th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {segments.map((segment) => {
                    const filters = parseSegmentFilters(segment.filters);
                    const size = sizes.get(segment.id);
                    return (
                      <tr key={segment.id}>
                        <td>
                          <Link href={`/control/crm/segments/${segment.id}`}>
                            {segment.name}
                          </Link>
                          {segment.description && (
                            <div className={styles.cellMuted}>
                              {segment.description}
                            </div>
                          )}
                        </td>
                        <td className={styles.cellMuted}>
                          {filters.conditions.length === 0
                            ? "No conditions — matches everyone"
                            : `${filters.conditions.length} condition${filters.conditions.length === 1 ? "" : "s"} · match ${filters.match === "any" ? "ANY" : "ALL"}`}
                        </td>
                        <td>
                          <span className={styles.cellStrong}>
                            {size === null || size === undefined ? "—" : size}
                          </span>
                        </td>
                        <td className={styles.cellMuted}>
                          {formatDate(segment.created_at)}
                        </td>
                        <td>
                          <div className={styles.linkRow}>
                            <Link
                              href={`/control/crm/segments/${segment.id}`}
                              className={styles.btnQuiet}
                            >
                              View
                            </Link>
                            <form action={deleteSegment}>
                              <input
                                type="hidden"
                                name="id"
                                value={segment.id}
                              />
                              <button
                                type="submit"
                                className={styles.btnQuietDanger}
                              >
                                Delete
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5} style={{ padding: 0, borderBottom: "none" }}>
                      <a href="#create-segment" className={styles.ghostRow}>
                        + New segment
                      </a>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {segments.length > MAX_EVALUATED && (
            <p className={styles.panelHint} style={{ margin: "14px 0 0" }}>
              Showing live sizes for the {MAX_EVALUATED} most recent segments.
            </p>
          )}
        </div>
      )}

      <section
        className={styles.plainSection}
        id="create-segment"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Create a segment</h2>
        <p className={styles.panelHint}>
          Name it now — you will define its filter conditions on the next
          screen.
        </p>
        <form action={createSegment} className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Name *</span>
              <input
                className={styles.input}
                name="name"
                placeholder="e.g. Customers with open deals"
                required
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Description</span>
              <input
                className={styles.input}
                name="description"
                placeholder="What is this audience for?"
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Create segment
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
