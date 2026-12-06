import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Form, FormSubmission } from "@/types/control/forms";
import CrmHeader from "../../crm/crm-header";
import { deleteForm, updateForm } from "../actions";
import FieldBuilder from "./field-builder";
import styles from "../../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type SubmissionRow = FormSubmission & {
  contacts: { first_name: string; last_name: string | null } | null;
};

export default async function FormEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: formData } = await supabase
    .from("forms")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!formData) notFound();
  const form = formData as Form;
  const fields = Array.isArray(form.fields) ? form.fields : [];
  const settings = form.settings ?? {};

  const { data: submissionsData } = await supabase
    .from("form_submissions")
    .select("*, contacts(first_name, last_name)")
    .eq("form_id", id)
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const submissions = (submissionsData ?? []) as SubmissionRow[];
  const labelByKey = new Map(fields.map((field) => [field.key, field.label]));

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Lead Capture"
        title={form.name}
        subtitle={`Form in ${context.workspace.name} · ${submissions.length} submission${submissions.length === 1 ? "" : "s"}`}
      />

      {query.error && (
        <div className={styles.notice}>
          Something went wrong saving that form. Please check the fields and try again.
        </div>
      )}
      {query.saved && (
        <div className={styles.notice} style={{ borderColor: "rgba(74, 222, 128, 0.35)", background: "rgba(74, 222, 128, 0.08)", color: "#bbf7d0" }}>
          Form saved.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <span className={styles.badge}>{form.is_active ? "Active" : "Off"}</span>
          <span className={styles.muted}>Public link:</span>
          <input
            className={styles.input}
            readOnly
            value={`/f/${form.id}`}
            style={{ width: 220 }}
            aria-label="Public form link"
          />
          <Link href="/control/forms" className={styles.muted} style={{ marginLeft: "auto" }}>
            ← All forms
          </Link>
        </div>

        <form action={updateForm}>
          <input type="hidden" name="id" value={form.id} />
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Form name *
              <input className={styles.input} name="name" defaultValue={form.name} required />
            </label>
            <label className={styles.field}>
              Description
              <input
                className={styles.input}
                name="description"
                defaultValue={form.description ?? ""}
              />
            </label>
            <label className={styles.field}>
              Success message
              <input
                className={styles.input}
                name="success_message"
                defaultValue={settings.success_message ?? ""}
                placeholder="Thanks — we will be in touch shortly."
              />
            </label>
            <label className={styles.field}>
              Redirect URL (optional)
              <input
                className={styles.input}
                name="redirect_url"
                defaultValue={settings.redirect_url ?? ""}
                placeholder="https://…"
              />
            </label>
          </div>

          <div className={styles.toolbar}>
            <label className={styles.muted} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" name="is_active" defaultChecked={form.is_active} />
              Form is active (public link accepts submissions)
            </label>
            <label className={styles.muted} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="checkbox"
                name="create_contact"
                defaultChecked={settings.create_contact === true}
              />
              Create a CRM contact from each submission (matched by email)
            </label>
          </div>

          <h3 style={{ margin: "18px 0 10px" }}>Fields</h3>
          <FieldBuilder initialFields={fields} />

          <div style={{ marginTop: 18 }}>
            <button type="submit" className={styles.button}>
              Save form
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Submissions</h2>
        {submissions.length === 0 ? (
          <div className={styles.empty}>
            No submissions yet. Share the public link and responses will appear here.
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Received</th>
                <th>Contact</th>
                <th>Answers</th>
              </tr>
            </thead>
            <tbody>
              {submissions.map((submission) => (
                <tr key={submission.id}>
                  <td className={styles.muted} style={{ whiteSpace: "nowrap" }}>
                    {new Date(submission.created_at).toLocaleString()}
                  </td>
                  <td>
                    {submission.contact_id && submission.contacts ? (
                      <Link href={`/control/crm/contacts/${submission.contact_id}`}>
                        {contactName(submission.contacts)}
                      </Link>
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </td>
                  <td>
                    {Object.entries(submission.data ?? {}).map(([key, value]) => (
                      <div key={key} style={{ marginBottom: 4 }}>
                        <span className={styles.muted}>{labelByKey.get(key) ?? key}: </span>
                        {Array.isArray(value) ? value.join(", ") : String(value ?? "")}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Danger zone</h2>
        <p className={styles.muted}>
          Deleting this form also deletes all of its submissions. Contacts already created stay in the CRM.
        </p>
        <form action={deleteForm}>
          <input type="hidden" name="id" value={form.id} />
          <button type="submit" className={styles.buttonSecondary}>
            Delete form
          </button>
        </form>
      </section>
    </main>
  );
}
