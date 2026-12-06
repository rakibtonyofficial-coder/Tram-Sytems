import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Funnel } from "@/types/control/pages";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { createFunnel } from "./actions";
import styles from "../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-name": "Please give the funnel a name.",
};

export default async function FunnelsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("funnels")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const funnels = (data ?? []) as Funnel[];

  // Step counts per funnel: one query, grouped in memory.
  const { data: stepRows } = await supabase
    .from("funnel_steps")
    .select("funnel_id")
    .eq("workspace_id", context.workspace.id);

  const counts = new Map<string, number>();
  for (const row of stepRows ?? []) {
    counts.set(row.funnel_id, (counts.get(row.funnel_id) ?? 0) + 1);
  }

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Websites"
        title="Funnels"
        subtitle={`${funnels.length} funnel${funnels.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong saving that funnel. Please check the fields and try again."}
        </div>
      )}

      <section className={styles.panel}>
        {funnels.length === 0 && !error ? (
          <div className={styles.empty}>
            No funnels yet. Create the first one below — it starts with a Landing
            step and a Thank you step, ready to customise.
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Steps</th>
                <th>Created</th>
                <th>Public link</th>
              </tr>
            </thead>
            <tbody>
              {funnels.map((funnel) => (
                <tr key={funnel.id}>
                  <td>
                    <Link href={`/control/funnels/${funnel.id}`}>{funnel.name}</Link>
                    <div className={styles.muted}>/{funnel.slug}</div>
                  </td>
                  <td>
                    <span className={styles.badge}>
                      {funnel.is_published ? "Published" : "Draft"}
                    </span>
                  </td>
                  <td>{counts.get(funnel.id) ?? 0}</td>
                  <td className={styles.muted}>
                    {new Date(funnel.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    {funnel.is_published ? (
                      <input
                        className={styles.input}
                        readOnly
                        value={`/go/${funnel.slug}`}
                        style={{ width: 190 }}
                        aria-label={`Public link for ${funnel.name}`}
                      />
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Create a funnel</h2>
        <form action={createFunnel}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Funnel name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Slug (optional)
              <input
                className={styles.input}
                name="slug"
                placeholder="auto from name"
              />
            </label>
            <label className={styles.field}>
              Primary colour
              <input
                className={styles.input}
                name="primary_color"
                placeholder="#8b5cf6"
              />
            </label>
          </div>
          <button type="submit" className={styles.button}>
            Create funnel
          </button>
          <p className={styles.muted} style={{ margin: "10px 0 0" }}>
            You will land on the funnel editor to build out the steps.
          </p>
        </form>
      </section>
    </main>
  );
}
