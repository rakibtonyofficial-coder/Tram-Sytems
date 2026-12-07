import Link from "next/link";
import { ArrowUpRight, ClipboardList, Plus, Send, Users } from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { loadWebsiteCounts } from "@/lib/control/websites";
import { createForm } from "./actions";
import FormsClient, { type FormListItem } from "./forms-client";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "Please enter a name for your form.",
  "create-failed": "The form could not be created. Please try again.",
  "update-failed": "The form could not be updated. Please try again.",
};

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [context, params] = await Promise.all([getWorkspaceContext(), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forms")
    .select("id, name, description, is_active, created_at")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const forms = (data ?? []) as FormListItem[];
  const counts = await loadWebsiteCounts(supabase, context.workspace.id, {
    formIds: forms.map((form) => form.id),
  });
  const submissionCounts = Object.fromEntries(counts.formSubmissions);
  const activeCount = forms.filter((form) => form.is_active).length;
  const totalSubmissions = [...counts.formSubmissions.values()].reduce((sum, count) => sum + count, 0);

  const stats = [
    { label: "Forms", value: forms.length, hint: "In this workspace", icon: ClipboardList },
    { label: "Active", value: activeCount, hint: "Accepting responses", icon: Send },
    { label: "Submissions", value: totalSubmissions, hint: "Across your forms", icon: Users },
  ];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Lead Capture</p>
          <h1 className={ui.title}>Forms that <em>convert</em></h1>
          <p className={ui.subtitle}>
            Capture leads for {context.workspace.name}. Every form has a shareable public link and can create a CRM contact.
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/pages" className={ui.btnGhost}>Embed in a page <ArrowUpRight size={15} /></Link>
          <a href="#create-form" className={ui.btnPrimary}><Plus size={16} /> New form</a>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The forms tables are not available yet. Apply the Supabase forms migration, then reload this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>{ERROR_MESSAGES[params.error] ?? "Something went wrong. Please try again."}</div>
      )}

      <div className={ui.stats}>
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.label} className={`${ui.stat} ${w.elevate}`}>
              <div className={w.statTop}><span className={ui.statLabel}>{stat.label}</span><Icon size={17} aria-hidden /></div>
              <span className={ui.statValue}>{stat.value}</span>
              <span className={ui.statHint}>{stat.hint}</span>
            </article>
          );
        })}
      </div>

      <FormsClient initialForms={forms} submissionCounts={submissionCounts} />

      <section id="create-form" className={`${ui.panel} ${w.createPanel}`}>
        <div className={w.createHeading}>
          <div className={w.createIcon}><ClipboardList size={19} /></div>
          <div>
            <h2 className={ui.panelTitle}>Create a form</h2>
            <p className={ui.panelHint}>Start with a name. You can add fields and customize the success experience next.</p>
          </div>
        </div>
        <form action={createForm} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Form name *</span>
              <input className={ui.input} name="name" placeholder="e.g. Project inquiry" required />
            </label>
            <label className={`${ui.field} ${ui.grow}`}>
              <span className={ui.label}>Description</span>
              <input className={ui.input} name="description" placeholder="Tell visitors what this form is for" />
            </label>
            <div className={w.createSubmit}>
              <SubmitButton label="Create form" pendingLabel="Creating…" />
            </div>
          </div>
        </form>
      </section>
    </main>
  );
}
