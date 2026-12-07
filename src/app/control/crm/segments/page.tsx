import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { evaluateSegment } from "./evaluate";
import { parseSegmentFilters, type Segment } from "./model";
import { createSegment, deleteSegment } from "./actions";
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
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / CRM</p>
          <h1 className={styles.title}>
            Segments, <em>sharper audiences.</em>
          </h1>
          <p className={styles.subtitle}>
            Saved audiences in {context.workspace.name} that stay current on
            their own — define the conditions once and the matching contacts
            update as your CRM changes.
          </p>
        </div>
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
        <section className={styles.panel}>
          {segments.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>No segments yet</p>
              <p className={styles.emptyText}>
                Create your first segment below — for example, customers with
                no recent activity, or every lead from one source.
              </p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Conditions</th>
                    <th>Matching contacts</th>
                    <th>Created</th>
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
                              className={`${styles.btnGhost} ${styles.btnSmall}`}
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
                                className={`${styles.btnDanger} ${styles.btnSmall}`}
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
              </table>
            </div>
          )}
          {segments.length > MAX_EVALUATED && (
            <p className={styles.panelHint} style={{ margin: "14px 0 0" }}>
              Showing live sizes for the {MAX_EVALUATED} most recent segments.
            </p>
          )}
        </section>
      )}

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Create a segment</h2>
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
