import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { createFunnel } from "./actions";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type FunnelRow = {
  id: string;
  name: string;
  slug: string;
  is_published: boolean;
  created_at: string;
};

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

  // Funnels + step counts in ONE parallel wave (previously two
  // sequential round trips), with the funnels select narrowed to
  // the columns this table renders.
  const [{ data, error }, { data: stepRows }] = await Promise.all([
    supabase
      .from("funnels")
      .select("id, name, slug, is_published, created_at")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("funnel_steps")
      .select("funnel_id")
      .eq("workspace_id", context.workspace.id),
  ]);

  const funnels = (data ?? []) as FunnelRow[];

  const counts = new Map<string, number>();
  for (const row of stepRows ?? []) {
    counts.set(row.funnel_id, (counts.get(row.funnel_id) ?? 0) + 1);
  }

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>
            <em>Funnels</em>
          </h1>
          <p className={ui.subtitle}>
            {`${funnels.length} funnel${funnels.length === 1 ? "" : "s"} in ${context.workspace.name}`}
          </p>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then reload
          this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong saving that funnel. Please check the fields and try again."}
        </div>
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>All funnels</h2>
        <p className={ui.panelHint}>
          Multi-step journeys — publish a funnel to get its public link.
        </p>
        {funnels.length === 0 && !error ? (
          <div className={ui.empty}>
            <p className={ui.emptyTitle}>No funnels yet</p>
            <p className={ui.emptyText}>
              Create the first one below — it starts with a Landing step and a
              Thank you step, ready to customise.
            </p>
          </div>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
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
                      <Link href={`/control/funnels/${funnel.id}`}>
                        {funnel.name}
                      </Link>
                      <div className={ui.cellMuted}>/{funnel.slug}</div>
                    </td>
                    <td>
                      {funnel.is_published ? (
                        <span className={`${ui.badge} ${ui.badgeGreen}`}>
                          Published
                        </span>
                      ) : (
                        <span className={ui.badge}>Draft</span>
                      )}
                    </td>
                    <td>{counts.get(funnel.id) ?? 0}</td>
                    <td className={ui.cellMuted}>
                      {new Date(funnel.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      {funnel.is_published ? (
                        <span className={ui.mono}>/go/{funnel.slug}</span>
                      ) : (
                        <span className={ui.cellMuted}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.panel} id="create-funnel">
        <h2 className={ui.panelTitle}>Create a funnel</h2>
        <p className={ui.panelHint}>
          You will land on the funnel editor to build out the steps.
        </p>
        <form action={createFunnel} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Funnel name *</span>
              <input className={ui.input} name="name" required />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Slug (optional)</span>
              <input
                className={ui.input}
                name="slug"
                placeholder="auto from name"
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Primary colour</span>
              <input
                className={ui.input}
                name="primary_color"
                placeholder="#D92D20"
              />
            </label>
          </div>
          <div>
            <SubmitButton label="Create funnel" pendingLabel="Creating…" />
          </div>
        </form>
      </section>
    </main>
  );
}
