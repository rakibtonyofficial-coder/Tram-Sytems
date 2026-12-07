import Link from "next/link";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import {
  countDuePeriods,
  parseRecurringItems,
  todayString,
  type RecurringInvoice,
  type RecurringStatus,
} from "@/lib/control/recurring";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  deleteTemplate,
  endTemplate,
  generateDue,
  generateTemplateNow,
  pauseTemplate,
  resumeTemplate,
  createTemplate,
} from "./actions";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type TemplateRow = RecurringInvoice & {
  companies: { name: string } | null;
  contacts: { first_name: string; last_name: string | null } | null;
  projects: { name: string } | null;
};

const FREQUENCY_OPTIONS = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
] as const;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A template needs a name before it can be created.",
  "create-failed":
    "Something went wrong creating that template. Please check the fields and try again.",
  "update-failed": "Something went wrong saving that change. Please try again.",
  "delete-failed": "Something went wrong deleting that template. Please try again.",
  "not-found": "That template no longer exists.",
};

function statusBadgeClass(status: RecurringStatus): string {
  switch (status) {
    case "active":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "paused":
      return `${ui.badge} ${ui.badgeAmber}`;
    default:
      return ui.badge;
  }
}

function frequencyLabel(value: string): string {
  return (
    FREQUENCY_OPTIONS.find((option) => option.value === value)?.label ?? value
  );
}

export default async function RecurringBillingPage({
  searchParams,
}: {
  searchParams: Promise<{
    generated?: string;
    numbers?: string;
    failed?: string;
    error?: string;
    info?: string;
  }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const { data, error } = await supabase
    .from("recurring_invoices")
    .select("*, companies(name), contacts(first_name, last_name), projects(name)")
    .eq("workspace_id", workspaceId)
    .order("next_run_date", { ascending: true })
    .limit(200);

  const templates = ((data ?? []) as TemplateRow[]).map((row) => ({
    ...row,
    items: parseRecurringItems(row.items),
  }));

  const [{ data: companies }, { data: contacts }] = await Promise.all([
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .order("first_name"),
  ]);

  const today = todayString();

  const hasBillableItems = (template: TemplateRow): boolean =>
    template.items.some((item) => item.description.trim().length > 0);

  const duePeriodsFor = (template: TemplateRow): number =>
    template.status === "active" ? countDuePeriods(template, today) : 0;

  const dueTemplates = templates.filter(
    (template) => duePeriodsFor(template) > 0 && hasBillableItems(template)
  );
  const dueWithoutItems = templates.filter(
    (template) => duePeriodsFor(template) > 0 && !hasBillableItems(template)
  );
  const totalDueInvoices = dueTemplates.reduce(
    (sum, template) => sum + duePeriodsFor(template),
    0
  );
  const cappedAtBatch = dueTemplates.some(
    (template) => duePeriodsFor(template) >= 12
  );
  const activeCount = templates.filter((t) => t.status === "active").length;
  const generatedToDate = templates.reduce(
    (sum, template) => sum + template.generated_count,
    0
  );

  const perRunTotal = (template: TemplateRow): number =>
    computeInvoiceTotals(template.items, Number(template.tax_rate), 0)
      .totalCents;

  const generatedCount = params.generated
    ? Number.parseInt(params.generated, 10) || 0
    : 0;
  const shownNumbers = params.numbers ? params.numbers.split(", ") : [];
  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["create-failed"])
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Finance / Recurring billing</p>
          <h1 className={ui.title}>
            Recurring billing, <em>on rhythm.</em>
          </h1>
          <p className={ui.subtitle}>
            {templates.length} template{templates.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name}
          </p>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The recurring billing table is not live on Supabase yet. Run the
          finance migration (supabase/migrations/20261207004000_finance.sql) in
          the Supabase SQL Editor, then reload this page.
        </div>
      )}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}
      {params.info === "not-due" && (
        <div className={ui.notice}>
          That template is not due yet — invoices are only generated once a
          scheduled run date has arrived.
        </div>
      )}
      {generatedCount > 0 && (
        <div className={ui.notice}>
          Generated {generatedCount} draft invoice
          {generatedCount === 1 ? "" : "s"}
          {shownNumbers.length > 0 && (
            <>
              : {shownNumbers.join(", ")}
              {generatedCount > shownNumbers.length &&
                ` and ${generatedCount - shownNumbers.length} more`}
            </>
          )}
          . They are drafts — review and send them from{" "}
          <Link href="/control/invoices">Invoices</Link>.
          {params.failed &&
            ` ${params.failed} template(s) could not be generated and are still due below.`}
        </div>
      )}
      {generatedCount === 0 && params.failed && (
        <div className={ui.error}>
          Generation ran, but {params.failed} template(s) could not be
          generated — they are still marked due below. A template with no line
          items cannot generate an invoice.
        </div>
      )}

      <div className={ui.notice}>
        <strong>How generation works:</strong> Brand You Brain does not run a
        background billing job yet, so invoices are <em>not</em> created
        automatically overnight. Generation happens here, under your sign-in,
        when you click “Generate due invoices”. This page always shows exactly
        what is due, and generating is safe to repeat — each scheduled period
        is generated once, and the schedule advances as invoices are created.
      </div>

      <div className={ui.stats}>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Active templates</p>
          <p className={ui.statValue}>{activeCount}</p>
          <p className={ui.statHint}>Running on a schedule</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Due now</p>
          <p className={ui.statValue}>{dueTemplates.length}</p>
          <p className={ui.statHint}>Templates past a run date</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Invoices waiting</p>
          <p className={ui.statValue}>{totalDueInvoices}</p>
          <p className={ui.statHint}>Would be created by generating now</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Generated to date</p>
          <p className={ui.statValue}>{generatedToDate}</p>
          <p className={ui.statHint}>Invoices created from templates</p>
        </div>
      </div>

      {totalDueInvoices > 0 && (
        <section className={ui.panel}>
          <h2 className={ui.panelTitle}>
            {dueTemplates.length} template{dueTemplates.length === 1 ? "" : "s"}{" "}
            due — {totalDueInvoices} invoice{totalDueInvoices === 1 ? "" : "s"}{" "}
            to generate
          </h2>
          <p className={ui.panelHint}>
            Generating creates draft invoices dated on each scheduled run
            date, then advances every template to its next period.
            {cappedAtBatch &&
              " Large backlogs are generated in batches of up to 12 invoices per template per run — generate again to continue catching up."}
            {dueWithoutItems.length > 0 &&
              ` ${dueWithoutItems.length} other template(s) are also due but have no line items yet, so they are not counted here.`}
          </p>
          <form action={generateDue}>
            <button type="submit" className={ui.btnPrimary}>
              Generate due invoices
            </button>
          </form>
        </section>
      )}
      {totalDueInvoices === 0 && dueWithoutItems.length > 0 && !error && (
        <div className={ui.notice}>
          {dueWithoutItems.length} template
          {dueWithoutItems.length === 1 ? " is" : "s are"} due but ha
          {dueWithoutItems.length === 1 ? "s" : "ve"} no line items yet — open
          the template and add what each run should charge for.
        </div>
      )}

      {templates.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No recurring templates yet</p>
          <p className={ui.emptyText}>
            Create a template below — set the client, the schedule and the line
            items once, then generate each period&rsquo;s invoice from here.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Template</th>
                <th>Client</th>
                <th style={{ textAlign: "right" }}>Per run</th>
                <th>Frequency</th>
                <th>Next run</th>
                <th>Status</th>
                <th>Generated</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => {
                const due = duePeriodsFor(template);
                const isDue = due > 0;
                const billable = hasBillableItems(template);
                const client =
                  template.companies?.name ??
                  (template.contacts
                    ? contactName(template.contacts)
                    : "—");
                return (
                  <tr key={template.id}>
                    <td>
                      <Link
                        href={`/control/finance/recurring/${template.id}`}
                      >
                        {template.name}
                      </Link>
                    </td>
                    <td>
                      {client}
                      {template.projects?.name && (
                        <div className={ui.cellMuted}>
                          {template.projects.name}
                        </div>
                      )}
                    </td>
                    <td
                      className={`${ui.mono} ${ui.cellStrong}`}
                      style={{ textAlign: "right" }}
                    >
                      {billable
                        ? formatMoney(perRunTotal(template), template.currency)
                        : "—"}
                    </td>
                    <td>
                      <span className={`${ui.badge} ${ui.badgePurple}`}>
                        {frequencyLabel(template.frequency)}
                      </span>
                    </td>
                    <td className={ui.cellMuted}>
                      {template.status === "ended" ? (
                        "—"
                      ) : isDue ? (
                        <span style={{ color: "#D92D20" }}>
                          {template.next_run_date} · due
                          {due > 1 ? ` (${due} periods)` : ""}
                        </span>
                      ) : (
                        template.next_run_date
                      )}
                    </td>
                    <td>
                      <span className={statusBadgeClass(template.status)}>
                        {template.status}
                      </span>
                    </td>
                    <td className={ui.cellMuted}>
                      {template.generated_count}
                      {template.last_generated_at && (
                        <div>
                          last{" "}
                          {new Date(
                            template.last_generated_at
                          ).toLocaleDateString()}
                        </div>
                      )}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          justifyContent: "flex-end",
                          alignItems: "flex-start",
                          flexWrap: "wrap",
                        }}
                      >
                        <Link
                          href={`/control/finance/recurring/${template.id}`}
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                        >
                          View
                        </Link>
                        {template.status === "active" &&
                          (isDue && billable ? (
                            <form action={generateTemplateNow}>
                              <input
                                type="hidden"
                                name="id"
                                value={template.id}
                              />
                              <button
                                type="submit"
                                className={`${ui.btnPrimary} ${ui.btnSmall}`}
                              >
                                Generate now
                              </button>
                            </form>
                          ) : (
                            <span
                              style={{
                                display: "inline-flex",
                                flexDirection: "column",
                                gap: 2,
                              }}
                            >
                              <button
                                type="button"
                                disabled
                                className={`${ui.btnGhost} ${ui.btnSmall}`}
                                style={{ opacity: 0.55, cursor: "not-allowed" }}
                              >
                                Generate now
                              </button>
                              <span className={ui.cellMuted}>
                                {isDue
                                  ? "Add line items first"
                                  : "Not due yet"}
                              </span>
                            </span>
                          ))}
                        {template.status === "active" && (
                          <form action={pauseTemplate}>
                            <input
                              type="hidden"
                              name="id"
                              value={template.id}
                            />
                            <button
                              type="submit"
                              className={`${ui.btnGhost} ${ui.btnSmall}`}
                            >
                              Pause
                            </button>
                          </form>
                        )}
                        {template.status === "paused" && (
                          <form action={resumeTemplate}>
                            <input
                              type="hidden"
                              name="id"
                              value={template.id}
                            />
                            <button
                              type="submit"
                              className={`${ui.btnGhost} ${ui.btnSmall}`}
                            >
                              Resume
                            </button>
                          </form>
                        )}
                        {template.status !== "ended" && (
                          <form action={endTemplate}>
                            <input
                              type="hidden"
                              name="id"
                              value={template.id}
                            />
                            <button
                              type="submit"
                              className={`${ui.btnGhost} ${ui.btnSmall}`}
                            >
                              End
                            </button>
                          </form>
                        )}
                        <form action={deleteTemplate}>
                          <input
                            type="hidden"
                            name="id"
                            value={template.id}
                          />
                          <button
                            type="submit"
                            className={`${ui.btnDanger} ${ui.btnSmall}`}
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

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Create a template</h2>
        <p className={ui.panelHint}>
          Starts empty — add line items and fine-tune the schedule on the next
          screen. The first run is scheduled for today; adjust the start date
          there if the first invoice should come later.
        </p>
        <form action={createTemplate} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Name</span>
              <input
                className={ui.input}
                name="name"
                placeholder="Monthly retainer — Acme"
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Company</span>
              <select className={ui.select} name="company_id" defaultValue="">
                <option value="">No company</option>
                {(companies ?? []).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Contact</span>
              <select className={ui.select} name="contact_id" defaultValue="">
                <option value="">No contact</option>
                {(contacts ?? []).map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactName(contact)}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Frequency</span>
              <select
                className={ui.select}
                name="frequency"
                defaultValue="monthly"
              >
                {FREQUENCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create template
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
