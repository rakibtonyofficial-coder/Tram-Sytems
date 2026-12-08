import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Form, FormSubmission } from "@/types/control/forms";
import { deleteForm, updateForm } from "../actions";
import FormBuilder from "./form-builder";
import ConnectPanel from "./connect-panel";
import SubmitButton from "../../ui/submit-button";
import ui from "../../ui/ui.module.css";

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

  const [formResult, submissionsResult] = await Promise.all([
    supabase
      .from("forms")
      .select("*")
      .eq("id", id)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle(),
    supabase
      .from("form_submissions")
      .select("id, workspace_id, form_id, contact_id, data, created_at, contacts(first_name, last_name)", { count: "exact" })
      .eq("form_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (!formResult.data) notFound();
  const formData = formResult.data;
  const form = formData as Form;
  const fields = Array.isArray(form.fields) ? form.fields : [];
  const settings = form.settings ?? {};

  const submissions = (submissionsResult.data ?? []) as unknown as SubmissionRow[];
  const submissionCount = submissionsResult.count ?? submissions.length;
  const labelByKey = new Map(fields.map((field) => [field.key, field.label]));

  // Absolute public URL for sharing / embedding (same origin
  // derivation the client portal invite links use).
  const headerStore = await headers();
  const origin = `${headerStore.get("x-forwarded-proto") ?? "https"}://${
    headerStore.get("host") ?? "localhost:3000"
  }`;
  const publicUrl = `${origin}/f/${form.id}`;
  const embedCode = `<iframe src="${publicUrl}?embed=1" width="100%" height="640" style="border:0" title="${form.name.replace(/"/g, "'")}" loading="lazy"></iframe>`;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Lead Capture</p>
          <h1 className={ui.title}>{form.name}</h1>
          <p className={ui.subtitle}>
            Form in {context.workspace.name} · {submissionCount} submission{submissionCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/forms" className={ui.btnGhost}>
            ← All forms
          </Link>
        </div>
      </header>

      {query.error && (
        <div className={ui.error}>
          Something went wrong saving that form. Please check the fields and try again.
        </div>
      )}
      {query.saved && (
        <div className={ui.notice} style={{ borderColor: "rgba(18, 128, 92, 0.35)", background: "rgba(18, 128, 92, 0.08)", color: "#12805C" }}>
          Form saved.
        </div>
      )}

      <section className={ui.panel}>
        <div className={ui.linkRow} style={{ marginBottom: 12 }}>
          <span className={`${ui.badge} ${form.is_active ? ui.badgeGreen : ""}`}>
            {form.is_active ? "Active" : "Off"}
          </span>
          <h2 className={ui.panelTitle} style={{ margin: 0 }}>
            Share &amp; connect
          </h2>
        </div>
        <ConnectPanel
          publicUrl={publicUrl}
          embedCode={embedCode}
          isActive={form.is_active}
        />
      </section>

      <form action={updateForm}>
        <input type="hidden" name="id" value={form.id} />
        <FormBuilder
          initialFields={fields}
          initialName={form.name}
          initialDescription={form.description ?? ""}
          initialIsActive={form.is_active}
          initialSettings={settings}
        />
        <div style={{ marginTop: 14 }}>
          <SubmitButton label="Save form" pendingLabel="Saving…" />
        </div>
      </form>

      <section>
        <h2 className={ui.panelTitle}>Submissions</h2>
        <p className={ui.panelHint}>
          Responses received through the public link, newest first.
        </p>
        {submissions.length === 0 ? (
          <div className={ui.empty}>
            <p className={ui.emptyTitle}>No submissions yet</p>
            <p className={ui.emptyText}>
              Share the public link and responses will appear here.
            </p>
          </div>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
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
                    <td className={ui.cellMuted} style={{ whiteSpace: "nowrap" }}>
                      {new Date(submission.created_at).toLocaleString()}
                    </td>
                    <td>
                      {submission.contact_id && submission.contacts ? (
                        <Link href={`/control/crm/contacts/${submission.contact_id}`}>
                          {contactName(submission.contacts)}
                        </Link>
                      ) : (
                        <span className={ui.cellMuted}>—</span>
                      )}
                    </td>
                    <td>
                      {Object.entries(submission.data ?? {}).map(([key, value]) => (
                        <div key={key} style={{ marginBottom: 4 }}>
                          <span className={ui.cellMuted}>{labelByKey.get(key) ?? key}: </span>
                          {Array.isArray(value) ? value.join(", ") : String(value ?? "")}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Danger zone</h2>
        <p className={ui.panelHint}>
          Deleting this form also deletes all of its submissions. Contacts already created stay in the CRM.
        </p>
        <form action={deleteForm}>
          <input type="hidden" name="id" value={form.id} />
          <SubmitButton label="Delete form" pendingLabel="Deleting…" className={ui.btnDanger} />
        </form>
      </section>
    </main>
  );
}
