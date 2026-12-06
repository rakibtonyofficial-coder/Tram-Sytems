import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Form } from "@/types/control/forms";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import { createForm, toggleFormActive } from "./actions";
import styles from "../crm/crm.module.css";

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
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Lead Capture"
        title="Forms"
        subtitle={`${forms.length} form${forms.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong saving that form. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        {forms.length === 0 && !error ? (
          <div className={styles.empty}>
            No forms yet. Create the first one below — every form gets a public link that feeds submissions straight into this workspace.
          </div>
        ) : (
          <table className={styles.table}>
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
                      <div className={styles.muted}>{form.description}</div>
                    ) : null}
                  </td>
                  <td>
                    <span className={styles.badge}>
                      {form.is_active ? "Active" : "Off"}
                    </span>
                  </td>
                  <td>{counts.get(form.id) ?? 0}</td>
                  <td className={styles.muted}>
                    {new Date(form.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <input
                      className={styles.input}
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
                      <button type="submit" className={styles.buttonSecondary}>
                        {form.is_active ? "Turn off" : "Turn on"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Create a form</h2>
        <form action={createForm}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Form name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Description
              <input className={styles.input} name="description" />
            </label>
          </div>
          <button type="submit" className={styles.button}>
            Create form
          </button>
          <p className={styles.muted} style={{ margin: "10px 0 0" }}>
            You will land on the form editor to add fields and publish the link.
          </p>
        </form>
      </section>
    </main>
  );
}
