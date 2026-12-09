import Link from "next/link";
import { notFound } from "next/navigation";
import {
  computeInvoiceTotals,
  formatMoney,
} from "@/lib/control/invoicing";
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
import type { Product } from "@/types/control/invoicing";
import {
  addTemplateItem,
  deleteTemplate,
  endTemplate,
  generateTemplateNow,
  pauseTemplate,
  removeTemplateItem,
  resumeTemplate,
  updateTemplate,
} from "../actions";
import {
  Building2,
  CalendarClock,
  CalendarDays,
  CircleDot,
  Folder,
  Globe,
  Hash,
  Receipt,
  Repeat,
} from "lucide-react";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type TemplateRow = RecurringInvoice & {
  companies: { id: string; name: string } | null;
  contacts: { id: string; first_name: string; last_name: string | null } | null;
  projects: { id: string; name: string } | null;
};

const CURRENCIES = ["EUR", "USD", "GBP", "BDT", "AED", "INR"];

const FREQUENCY_OPTIONS = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly" },
] as const;

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A template needs a name.",
  "update-failed": "Something went wrong saving that change. Please try again.",
  "invalid-dates": "The start date is not a valid date.",
  "end-before-start": "The end date must be on or after the start date.",
  "item-missing-description":
    "A line item needs a description — pick a product or type one in.",
  "item-failed": "Something went wrong saving that line item. Please try again.",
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

export default async function RecurringTemplateDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: templateData } = await supabase
    .from("recurring_invoices")
    .select(
      "*, companies(id, name), contacts(id, first_name, last_name), projects(id, name)"
    )
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!templateData) notFound();
  const row = templateData as TemplateRow;
  const template: TemplateRow = {
    ...row,
    items: parseRecurringItems(row.items),
  };

  const [
    { data: productsData },
    { data: companies },
    { data: contacts },
    { data: projects },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true)
      .order("name"),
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
    supabase
      .from("projects")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .order("name"),
  ]);

  const products = (productsData ?? []) as Product[];
  const items = template.items;
  const totals = computeInvoiceTotals(items, Number(template.tax_rate), 0);

  const today = todayString();
  const duePeriods =
    template.status === "active" ? countDuePeriods(template, today) : 0;
  const hasBillableItems = items.some(
    (item) => item.description.trim().length > 0
  );
  const isDue = duePeriods > 0;
  const clientName =
    template.companies?.name ??
    (template.contacts ? contactName(template.contacts) : "No client linked");
  const errorMessage = query.error
    ? (ERROR_MESSAGES[query.error] ?? ERROR_MESSAGES["update-failed"])
    : null;

  return (
    <main className={ui.page}>
      <div className={ui.docWrap}>
        <Link href="/control/finance/recurring" className={ui.docBack}>
          ← All templates
        </Link>
        <div className={ui.docIconSlot}>
          <Repeat size={30} strokeWidth={1.6} />
        </div>
        <h1 className={ui.docTitle}>{template.name}</h1>
        <p className={ui.docSubtitle}>
          {clientName} ·{" "}
          {FREQUENCY_OPTIONS.find((o) => o.value === template.frequency)
            ?.label ?? template.frequency}{" "}
          · {formatMoney(totals.totalCents, template.currency)} per run
        </p>
        <div className={ui.docActions}>
          <span className={statusBadgeClass(template.status)}>
            {template.status}
          </span>
        </div>

        {errorMessage && <div className={ui.error}>{errorMessage}</div>}

        <div className={ui.propList}>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CircleDot size={15} /> Status
            </span>
            <span className={ui.propValue}>
              <span className={statusBadgeClass(template.status)}>
                {template.status}
              </span>
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Building2 size={15} /> Client
            </span>
            <span className={ui.propValue}>{clientName}</span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Folder size={15} /> Project
            </span>
            <span className={ui.propValue}>
              {template.projects?.name ?? (
                <span className={ui.propMuted}>Empty</span>
              )}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Repeat size={15} /> Frequency
            </span>
            <span className={ui.propValue}>
              {FREQUENCY_OPTIONS.find((o) => o.value === template.frequency)
                ?.label ?? template.frequency}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Globe size={15} /> Currency
            </span>
            <span className={ui.propValue}>{template.currency}</span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CalendarClock size={15} /> Next run
            </span>
            <span className={ui.propValue}>
              {template.status === "ended" ? (
                <span className={ui.propMuted}>Empty</span>
              ) : isDue ? (
                <span style={{ color: "#D92D20" }}>
                  {template.next_run_date} · due
                  {duePeriods > 1 ? ` (${duePeriods} periods)` : ""}
                </span>
              ) : (
                template.next_run_date
              )}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Hash size={15} /> Invoices generated
            </span>
            <span className={ui.propValue}>{template.generated_count}</span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CalendarDays size={15} /> Last generated
            </span>
            <span className={ui.propValue}>
              {template.last_generated_at
                ? new Date(template.last_generated_at).toLocaleString()
                : "Never"}
            </span>
          </div>
        </div>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Schedule &amp; client</h2>
          <p className={ui.docSectionHint}>
            Who gets billed, how often, and on what terms. Invoices are
            generated as drafts with the run date as their issue date.
          </p>
            <form action={updateTemplate} className={ui.form}>
              <input type="hidden" name="id" value={template.id} />
              <label className={ui.field}>
                <span className={ui.label}>Name</span>
                <input
                  className={ui.input}
                  name="name"
                  defaultValue={template.name}
                  required
                />
              </label>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Company</span>
                  <select
                    className={ui.select}
                    name="company_id"
                    defaultValue={template.company_id ?? ""}
                  >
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
                  <select
                    className={ui.select}
                    name="contact_id"
                    defaultValue={template.contact_id ?? ""}
                  >
                    <option value="">No contact</option>
                    {(contacts ?? []).map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Project</span>
                  <select
                    className={ui.select}
                    name="project_id"
                    defaultValue={template.project_id ?? ""}
                  >
                    <option value="">No project</option>
                    {(projects ?? []).map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Currency</span>
                  <select
                    className={ui.select}
                    name="currency"
                    defaultValue={template.currency}
                  >
                    {CURRENCIES.includes(template.currency) ? null : (
                      <option value={template.currency}>
                        {template.currency}
                      </option>
                    )}
                    {CURRENCIES.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Frequency</span>
                  <select
                    className={ui.select}
                    name="frequency"
                    defaultValue={template.frequency}
                  >
                    {FREQUENCY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Tax rate %</span>
                  <input
                    className={ui.input}
                    name="tax_rate"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={template.tax_rate}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Due days after issue</span>
                  <input
                    className={ui.input}
                    name="due_days"
                    type="number"
                    step="1"
                    min="0"
                    defaultValue={template.due_days}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Start date</span>
                  <input
                    className={ui.input}
                    name="start_date"
                    type="date"
                    defaultValue={template.start_date}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>End date (optional)</span>
                  <input
                    className={ui.input}
                    name="end_date"
                    type="date"
                    defaultValue={template.end_date ?? ""}
                  />
                </label>
              </div>
              <p className={ui.panelHint} style={{ margin: 0 }}>
                {template.generated_count === 0
                  ? "Nothing generated yet — the first run is scheduled for the start date."
                  : `Next run is scheduled for ${template.next_run_date} and advances on its own as invoices are generated.`}
              </p>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Save template
                </button>
              </div>
            </form>
          </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Line items</h2>
          <p className={ui.docSectionHint}>
            What every generated invoice charges for.
          </p>
            {items.length === 0 ? (
              <p className={ui.cellMuted}>
                No line items yet — a template without items cannot generate
                an invoice.
              </p>
            ) : (
              <div className={ui.dbWrap}>
              <table className={ui.dbTable}>
                <colgroup>
                  <col style={{ minWidth: 220 }} />
                  <col style={{ minWidth: 70 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 110 }} />
                  <col style={{ minWidth: 90 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>
                      <span className={ui.dbTh}>
                        <Receipt size={13} /> Item
                      </span>
                    </th>
                    <th style={{ textAlign: "right" }}>Qty</th>
                    <th style={{ textAlign: "right" }}>Unit price</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index}>
                      <td className={ui.cellStrong}>{item.description}</td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {Number(item.quantity)}
                      </td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {formatMoney(item.unit_price_cents, template.currency)}
                      </td>
                      <td
                        className={`${ui.mono} ${ui.cellStrong}`}
                        style={{ textAlign: "right" }}
                      >
                        {formatMoney(
                          Math.round(
                            Number(item.quantity) * item.unit_price_cents
                          ),
                          template.currency
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <form action={removeTemplateItem}>
                          <input
                            type="hidden"
                            name="template_id"
                            value={template.id}
                          />
                          <input
                            type="hidden"
                            name="item_index"
                            value={index}
                          />
                          <button type="submit" className={ui.btnQuietDanger}>
                            Remove
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            <form
              action={addTemplateItem}
              className={ui.form}
              style={{ marginTop: 18 }}
            >
              <input type="hidden" name="template_id" value={template.id} />
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>
                    Product (fills description &amp; price)
                  </span>
                  <select className={ui.select} name="product_id" defaultValue="">
                    <option value="">Custom item</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} —{" "}
                        {formatMoney(product.price_cents, product.currency)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Description</span>
                  <input
                    className={ui.input}
                    name="description"
                    placeholder="Defaults to product name"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Qty</span>
                  <input
                    className={ui.input}
                    name="quantity"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue="1"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Unit price</span>
                  <input
                    className={ui.input}
                    name="unit_price"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="From product"
                  />
                </label>
              </div>
              <div>
                <button type="submit" className={ui.btnGhost}>
                  Add item
                </button>
              </div>
            </form>
        </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Generation</h2>
          <p className={ui.docSectionHint}>
            Invoices are created from this page, under your sign-in — there
            is no background billing job yet, so nothing is generated
            automatically.
          </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {template.status === "active" &&
                (isDue && hasBillableItems ? (
                  <form action={generateTemplateNow}>
                    <input type="hidden" name="id" value={template.id} />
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
                        : `Not due yet — next run ${template.next_run_date}`}
                    </span>
                  </span>
                ))}
              {template.status === "active" && (
                <form action={pauseTemplate}>
                  <input type="hidden" name="id" value={template.id} />
                  <input type="hidden" name="from_detail" value="1" />
                  <button type="submit" className={ui.btnQuiet}>
                    Pause
                  </button>
                </form>
              )}
              {template.status === "paused" && (
                <form action={resumeTemplate}>
                  <input type="hidden" name="id" value={template.id} />
                  <input type="hidden" name="from_detail" value="1" />
                  <button type="submit" className={ui.btnQuiet}>
                    Resume
                  </button>
                </form>
              )}
              {template.status !== "ended" && (
                <form action={endTemplate}>
                  <input type="hidden" name="id" value={template.id} />
                  <input type="hidden" name="from_detail" value="1" />
                  <button type="submit" className={ui.btnQuiet}>
                    End
                  </button>
                </form>
              )}
              <form action={deleteTemplate}>
                <input type="hidden" name="id" value={template.id} />
                <button type="submit" className={ui.btnQuietDanger}>
                  Delete
                </button>
              </form>
            </div>
            {template.status === "paused" && (
              <p className={ui.panelHint} style={{ marginTop: 12 }}>
                Paused templates do not generate. Resume to make this template
                due again — periods that passed while paused are generated on
                the next run.
              </p>
            )}
            {template.status === "ended" && (
              <p className={ui.panelHint} style={{ marginTop: 12 }}>
                This template has ended and will not generate again.
              </p>
            )}
          </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Per-run totals</h2>
          <p className={ui.docSectionHint}>
            What one generated invoice will total, from the line items and
            tax rate.
          </p>
            <div className={ui.listRow}>
              <span className={ui.cellMuted}>Subtotal</span>
              <span className={ui.mono}>
                {formatMoney(totals.subtotalCents, template.currency)}
              </span>
            </div>
            {totals.taxCents > 0 && (
              <div className={ui.listRow}>
                <span className={ui.cellMuted}>
                  Tax ({Number(template.tax_rate)}%)
                </span>
                <span className={ui.mono}>
                  {formatMoney(totals.taxCents, template.currency)}
                </span>
              </div>
            )}
            <div className={ui.listRow}>
              <span className={ui.cellStrong} style={{ fontSize: 15 }}>
                Total per run
              </span>
              <span
                className={`${ui.mono} ${ui.cellStrong}`}
                style={{ fontSize: 20, color: "#B42318" }}
              >
                {formatMoney(totals.totalCents, template.currency)}
              </span>
            </div>
        </section>
      </div>
    </main>
  );
}
