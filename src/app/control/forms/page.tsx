import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Form } from "@/types/control/forms";
import { createForm, toggleFormActive } from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("forms")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const forms = (data ?? []) as Form[];

  // Submission counts per form: one query, grouped in memory.
  const { data: submissionRows } = await supabase
    .from("form_submissions")
    .select("form_id")
    .eq("workspace_id", context.workspace.id);

  const counts = new Map<string, number>();
  for (const row of submissionRows ?? []) {
    counts.set(row.form_id, (counts.get(row.form_id) ?? 0) + 1);
  }

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Lead Capture</p>
          <h1 className={ui.title}>Forms</h1>
          <p className={ui.subtitle}>
            {forms.length} form{forms.length === 1 ? "" : "s"} in {context.workspace.name}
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
          Something went wrong saving that form. Please check the fields and try again.
        </div>
      )}

      {forms.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No forms yet</p>
          <p className={ui.emptyText}>
            Create the first one below — every form gets a public link that feeds submissions straight into this workspace.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Submissions</th>
                <th>Created</th>
                <th>Public link</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {forms.map((form) => (
                <tr key={form.id}>
                  <td>
                    <Link href={`/control/forms/${form.id}`}>{form.name}</Link>
                    {form.description ? (
                      <div className={ui.cellMuted}>{form.description}</div>
                    ) : null}
                  </td>
                  <td>
                    <span className={`${ui.badge} ${form.is_active ? ui.badgeGreen : ""}`}>
                      {form.is_active ? "Active" : "Off"}
                    </span>
                  </td>
                  <td>{counts.get(form.id) ?? 0}</td>
                  <td className={ui.cellMuted}>
                    {new Date(form.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <input
                      className={`${ui.input} ${ui.mono}`}
                      readOnly
                      value={`/f/${form.id}`}
                      style={{ width: 190 }}
                      aria-label={`Public link for ${form.name}`}
                    />
                  </td>
                  <td>
                    <form action={toggleFormActive}>
                      <input type="hidden" name="id" value={form.id} />
                      <input
                        type="hidden"
                        name="is_active"
                        value={form.is_active ? "false" : "true"}
                      />
                      <button type="submit" className={`${ui.btnGhost} ${ui.btnSmall}`}>
                        {form.is_active ? "Turn off" : "Turn on"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Create a form</h2>
        <p className={ui.panelHint}>
          You will land on the form editor to add fields and publish the link.
        </p>
        <form action={createForm} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Form name *</span>
              <input className={ui.input} name="name" required />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Description</span>
              <input className={ui.input} name="description" />
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create form
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
