import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import { loadCompanyTimeline } from "@/lib/control/relationship-timeline";
import RelationshipTimeline from "../../relationship-timeline";
import { createClient } from "@/lib/supabase/server";
import { contactName, type Company, type Contact, type Deal } from "@/types/control/crm";
import type { PortalAccess } from "@/types/control/portal";
import {
  PORTAL_ADMIN_ERRORS,
  PORTAL_ADMIN_MESSAGES,
} from "../../../portal/access-bits";
import { updateCompany } from "../actions";
import CompanyPortalPanel from "./portal-panel";
import {
  COMPANY_SIZES,
  COMPANY_STATUSES,
  toCompanyRow,
  type CompanyStatus,
} from "../types";
import {
  Building2,
  CircleDot,
  Factory,
  Globe,
  Link2,
  Mail,
  Phone,
  Users,
  Wallet,
} from "lucide-react";
import styles from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function stageBadgeClass(stage: string): string {
  switch (stage) {
    case "customer":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "prospect":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "lead":
    case "partner":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function dealStatusBadgeClass(status: string): string {
  switch (status) {
    case "won":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "lost":
      return `${styles.badge} ${styles.badgeRed}`;
    case "open":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function companyStatusBadgeClass(status: CompanyStatus): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "prospect":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function projectStatusBadgeClass(status: string): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
      return `${styles.badge} ${styles.badgeAmber}`;
    default:
      return styles.badge;
  }
}

type CompanyProject = {
  id: string;
  name: string;
  status: string;
  due_date: string | null;
};

type CompanyInvoice = {
  id: string;
  status: string;
  currency: string;
  tax_rate: number | string;
};

/**
 * Summarise a per-currency totals map: the largest currency becomes the
 * headline value; any others are listed in the hint so nothing is ever
 * silently merged across currencies.
 */
function moneySummary(
  totals: Map<string, number>,
  format: (amount: number, currency: string) => string,
  emptyCurrency = "EUR"
): { value: string; extra: string | null } {
  if (totals.size === 0) return { value: format(0, emptyCurrency), extra: null };
  const entries = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const [currency, amount] = entries[0];
  const rest = entries.slice(1);
  return {
    value: format(amount, currency),
    extra:
      rest.length > 0
        ? `plus ${rest.map(([c, a]) => format(a, c)).join(", ")}`
        : null,
  };
}

function formatDealMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

export default async function CompanyProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; portal?: string }>;
}) {
  const { id } = await params;
  const { error: portalError, portal: portalMessage } = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: companyData } = await supabase
    .from("companies")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!companyData) notFound();
  const company = toCompanyRow(companyData as Company);

  const [{ data: contactsData }, { data: dealsData }, { data: projectsData }] =
    await Promise.all([
      supabase
        .from("contacts")
        .select("*")
        .eq("company_id", id)
        .eq("workspace_id", context.workspace.id)
        .order("first_name"),
      supabase
        .from("deals")
        .select("*")
        .eq("company_id", id)
        .eq("workspace_id", context.workspace.id)
        .order("created_at", { ascending: false }),
      // Projects link to companies directly via projects.company_id.
      supabase
        .from("projects")
        .select("id, name, status, due_date")
        .eq("company_id", id)
        .eq("workspace_id", context.workspace.id)
        .order("created_at", { ascending: false }),
    ]);

  const contacts = (contactsData ?? []) as Contact[];
  const deals = (dealsData ?? []) as Deal[];
  const projects = (projectsData ?? []) as CompanyProject[];

  // Unified relationship timeline: this company's own rows plus
  // everything belonging to its contacts, in one chronological feed.
  const timeline = await loadCompanyTimeline(
    supabase,
    context.workspace.id,
    company,
    contacts.map((contact) => contact.id)
  );

  // ---- Client Portal access --------------------------------------------
  // Rows for this company. If the portal migration has not been
  // run yet the query errors — the panel then explains instead
  // of breaking the profile page.
  const { data: portalAccessData, error: portalAccessError } = await supabase
    .from("client_portal_access")
    .select("*")
    .eq("company_id", id)
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false });
  const portalAccessRows = (portalAccessData ?? []) as PortalAccess[];
  const portalInstalled = !portalAccessError;

  const headerStore = await headers();
  const portalOrigin = `${headerStore.get("x-forwarded-proto") ?? "https"}://${
    headerStore.get("host") ?? "localhost:3000"
  }`;

  // ---- Revenue overview -------------------------------------------------
  // Won / open pipeline come straight from this company's deals.
  const wonByCurrency = new Map<string, number>();
  const openByCurrency = new Map<string, number>();
  let wonDealCount = 0;
  let openDealCount = 0;
  for (const deal of deals) {
    if (deal.status === "won") {
      wonByCurrency.set(
        deal.currency,
        (wonByCurrency.get(deal.currency) ?? 0) + Number(deal.value)
      );
      wonDealCount += 1;
    } else if (deal.status === "open") {
      openByCurrency.set(
        deal.currency,
        (openByCurrency.get(deal.currency) ?? 0) + Number(deal.value)
      );
      openDealCount += 1;
    }
  }

  // Invoiced / collected: invoices carry a direct company_id FK
  // (20261206235600_invoicing.sql). We also include invoices issued to
  // one of this company's contacts when the invoice itself has no
  // company set, so revenue billed through a person still lands here.
  // Void invoices are excluded; invoice totals are computed from line
  // items + tax via the shared computeInvoiceTotals helper (there is
  // no total column on the invoices table).
  const contactIds = contacts.map((contact) => contact.id);
  const invoiceSelect = "id, status, currency, tax_rate";
  const { data: directInvoices } = await supabase
    .from("invoices")
    .select(invoiceSelect)
    .eq("company_id", id)
    .eq("workspace_id", context.workspace.id)
    .neq("status", "void");

  let viaContactInvoices: CompanyInvoice[] = [];
  if (contactIds.length > 0) {
    const { data: viaContacts } = await supabase
      .from("invoices")
      .select(invoiceSelect)
      .in("contact_id", contactIds)
      .is("company_id", null)
      .eq("workspace_id", context.workspace.id)
      .neq("status", "void");
    viaContactInvoices = (viaContacts ?? []) as CompanyInvoice[];
  }

  const companyInvoices = [
    ...((directInvoices ?? []) as CompanyInvoice[]),
    ...viaContactInvoices,
  ];
  const invoiceIds = companyInvoices.map((invoice) => invoice.id);

  let invoiceItems: {
    invoice_id: string;
    quantity: number | string;
    unit_price_cents: number;
  }[] = [];
  let invoicePayments: { invoice_id: string; amount_cents: number }[] = [];
  if (invoiceIds.length > 0) {
    const [{ data: itemsData }, { data: paymentsData }] = await Promise.all([
      supabase
        .from("invoice_items")
        .select("invoice_id, quantity, unit_price_cents")
        .in("invoice_id", invoiceIds)
        .eq("workspace_id", context.workspace.id),
      supabase
        .from("payments")
        .select("invoice_id, amount_cents")
        .in("invoice_id", invoiceIds)
        .eq("workspace_id", context.workspace.id),
    ]);
    invoiceItems = itemsData ?? [];
    invoicePayments = paymentsData ?? [];
  }

  const itemsByInvoice = new Map<string, typeof invoiceItems>();
  for (const item of invoiceItems) {
    const list = itemsByInvoice.get(item.invoice_id) ?? [];
    list.push(item);
    itemsByInvoice.set(item.invoice_id, list);
  }

  const invoicedByCurrency = new Map<string, number>();
  for (const invoice of companyInvoices) {
    const totals = computeInvoiceTotals(
      itemsByInvoice.get(invoice.id) ?? [],
      Number(invoice.tax_rate),
      0
    );
    invoicedByCurrency.set(
      invoice.currency,
      (invoicedByCurrency.get(invoice.currency) ?? 0) + totals.totalCents
    );
  }

  const currencyByInvoice = new Map(
    companyInvoices.map((invoice) => [invoice.id, invoice.currency])
  );
  const collectedByCurrency = new Map<string, number>();
  for (const payment of invoicePayments) {
    const currency = currencyByInvoice.get(payment.invoice_id) ?? "EUR";
    collectedByCurrency.set(
      currency,
      (collectedByCurrency.get(currency) ?? 0) + payment.amount_cents
    );
  }

  const wonSummary = moneySummary(wonByCurrency, formatDealMoney);
  const openSummary = moneySummary(openByCurrency, formatDealMoney);
  const invoicedSummary = moneySummary(invoicedByCurrency, (cents, currency) =>
    formatMoney(cents, currency)
  );
  const collectedSummary = moneySummary(
    collectedByCurrency,
    (cents, currency) => formatMoney(cents, currency)
  );

  return (
    <main className={styles.page}>
      <div className={styles.docWrapWide}>
      {portalError && (
        <div className={styles.error} style={{ marginBottom: 16 }}>
          {PORTAL_ADMIN_ERRORS[portalError] ?? "Something went wrong."}
        </div>
      )}
      {portalMessage && PORTAL_ADMIN_MESSAGES[portalMessage] && (
        <div className={styles.notice} style={{ marginBottom: 16 }}>
          {PORTAL_ADMIN_MESSAGES[portalMessage]}
        </div>
      )}
      <Link href="/control/crm/companies" className={styles.docBack}>
        ← All companies
      </Link>
      <div className={styles.docIconSlot}>
        {company.name.trim()[0]?.toUpperCase() ?? "?"}
      </div>
      <h1 className={styles.docTitle}>{company.name}</h1>
      <p className={styles.docSubtitle}>
        {company.industry ?? "Company profile"}
      </p>
      <div className={styles.docActions}>
        <span className={companyStatusBadgeClass(company.status)}>
          {company.status}
        </span>
        <span className={styles.badge}>
          {contacts.length} contact{contacts.length === 1 ? "" : "s"}
        </span>
        <span className={styles.badge}>
          {deals.length} deal{deals.length === 1 ? "" : "s"}
        </span>
      </div>

      <p className={styles.summaryLine}>
        Won revenue <strong>{wonSummary.value}</strong> ({wonDealCount} won
        deal{wonDealCount === 1 ? "" : "s"}
        {wonSummary.extra ? ` · ${wonSummary.extra}` : ""}) · Open pipeline{" "}
        <strong>{openSummary.value}</strong> ({openDealCount} open deal
        {openDealCount === 1 ? "" : "s"}
        {openSummary.extra ? ` · ${openSummary.extra}` : ""}) · Invoiced{" "}
        <strong>{invoicedSummary.value}</strong> ({companyInvoices.length}{" "}
        invoice{companyInvoices.length === 1 ? "" : "s"} excl. void
        {viaContactInvoices.length > 0
          ? ` · incl. ${viaContactInvoices.length} via contacts`
          : ""}
        {invoicedSummary.extra ? ` · ${invoicedSummary.extra}` : ""}) ·
        Collected <strong>{collectedSummary.value}</strong>
        {collectedSummary.extra ? ` (${collectedSummary.extra})` : ""}
      </p>

      <div className={styles.propList}>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <CircleDot size={15} /> Status
          </span>
          <span className={styles.propValue}>
            <span className={companyStatusBadgeClass(company.status)}>
              {company.status}
            </span>
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Factory size={15} /> Industry
          </span>
          <span className={styles.propValue}>
            {company.industry ?? (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Link2 size={15} /> Website
          </span>
          <span className={styles.propValue}>
            {company.website ? (
              /^https?:\/\//i.test(company.website) ? (
                <a href={company.website} target="_blank" rel="noreferrer">
                  {company.website}
                </a>
              ) : (
                company.website
              )
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Mail size={15} /> Email
          </span>
          <span className={styles.propValue}>
            {company.email ? (
              <a href={`mailto:${company.email}`}>{company.email}</a>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Phone size={15} /> Phone
          </span>
          <span className={styles.propValue}>
            {company.phone ? (
              <a href={`tel:${company.phone}`}>{company.phone}</a>
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Globe size={15} /> Country
          </span>
          <span className={styles.propValue}>
            {company.country ?? (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Users size={15} /> Size
          </span>
          <span className={styles.propValue}>
            {company.size ? (
              `${company.size} people`
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Wallet size={15} /> Annual revenue
          </span>
          <span className={styles.propValue}>
            {company.annual_revenue != null ? (
              Number(company.annual_revenue).toLocaleString()
            ) : (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
        <div className={styles.propRow}>
          <span className={styles.propLabel}>
            <Building2 size={15} /> Address
          </span>
          <span className={styles.propValue}>
            {company.address ?? (
              <span className={styles.propMuted}>Empty</span>
            )}
          </span>
        </div>
      </div>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Details</h2>
          <p className={styles.docSectionHint}>
            Profile information for this company.
          </p>
          <form action={updateCompany} className={styles.form}>
            <input type="hidden" name="id" value={company.id} />
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Company name *</span>
                <input
                  className={styles.input}
                  name="name"
                  defaultValue={company.name}
                  required
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Industry</span>
                <input
                  className={styles.input}
                  name="industry"
                  defaultValue={company.industry ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Website</span>
                <input
                  className={styles.input}
                  name="website"
                  defaultValue={company.website ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Email</span>
                <input
                  className={styles.input}
                  name="email"
                  type="email"
                  defaultValue={company.email ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Phone</span>
                <input
                  className={styles.input}
                  name="phone"
                  defaultValue={company.phone ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Address</span>
                <input
                  className={styles.input}
                  name="address"
                  defaultValue={company.address ?? ""}
                />
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Status</span>
                <select
                  className={styles.select}
                  name="status"
                  defaultValue={company.status}
                >
                  {COMPANY_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Company size</span>
                <select
                  className={styles.select}
                  name="size"
                  defaultValue={company.size ?? ""}
                >
                  <option value="">—</option>
                  {COMPANY_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size} people
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Country</span>
                <input
                  className={styles.input}
                  name="country"
                  defaultValue={company.country ?? ""}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Annual revenue</span>
                <input
                  className={styles.input}
                  name="annual_revenue"
                  type="number"
                  step="0.01"
                  min="0"
                  defaultValue={company.annual_revenue ?? ""}
                />
              </label>
            </div>
            <label className={styles.field}>
              <span className={styles.label}>Notes</span>
              <textarea
                className={styles.textarea}
                name="notes"
                defaultValue={company.notes ?? ""}
              />
            </label>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>
        </section>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Contacts at this company</h2>
          <p className={styles.docSectionHint}>
            People linked to {company.name}.
          </p>
          {contacts.length === 0 ? (
            <p className={styles.cellMuted}>
              No contacts linked yet. Add a contact and choose this company.
            </p>
          ) : (
            contacts.map((contact) => (
              <div key={contact.id} className={styles.listRow}>
                <span>
                  <Link href={`/control/crm/contacts/${contact.id}`} style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}>
                    {contactName(contact)}
                  </Link>
                  {contact.job_title && (
                    <span className={styles.cellMuted}>
                      {" "}
                      · {contact.job_title}
                    </span>
                  )}
                </span>
                <span className={stageBadgeClass(contact.lifecycle_stage)}>
                  {contact.lifecycle_stage}
                </span>
              </div>
            ))
          )}

        </section>

        <section className={styles.docSection}>
          <h3 className={styles.docSectionTitle}>Deals</h3>
          <p className={styles.docSectionHint}>
            Pipeline deals linked to this company.
          </p>
          {deals.length === 0 ? (
            <p className={styles.cellMuted}>
              No deals for this company yet.
            </p>
          ) : (
            deals.map((deal) => (
              <div key={deal.id} className={styles.listRow}>
                <Link href="/control/pipeline" style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}>{deal.title}</Link>
                <span className={styles.linkRow}>
                  <span className={styles.cellMuted}>
                    {deal.currency} {Number(deal.value).toLocaleString()}
                  </span>
                  <span className={dealStatusBadgeClass(deal.status)}>
                    {deal.status}
                  </span>
                </span>
              </div>
            ))
          )}
        </section>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Projects</h2>
        <p className={styles.docSectionHint}>
          Delivery work linked to {company.name}.
        </p>
        {projects.length === 0 ? (
          <p className={styles.cellMuted}>
            No projects linked to this company yet.
          </p>
        ) : (
          projects.map((project) => (
            <div key={project.id} className={styles.listRow}>
              <span>
                <Link
                  href={`/control/projects/${project.id}`}
                  style={{ color: "var(--tc-purple-light)", fontWeight: 600 }}
                >
                  {project.name}
                </Link>
                {project.due_date && (
                  <span className={styles.cellMuted}>
                    {" "}
                    · due {project.due_date}
                  </span>
                )}
              </span>
              <span className={projectStatusBadgeClass(project.status)}>
                {project.status.replace("_", " ")}
              </span>
            </div>
          ))
        )}
      </section>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Timeline</h2>
        <p className={styles.docSectionHint}>
          Everything that happened with {company.name} and its people in
          one feed — notes and follow-ups, deals, projects, invoices and
          payments, bookings, form submissions, portal requests and
          automations.
        </p>
        <RelationshipTimeline
          result={timeline}
          emptyText="Nothing yet. Activity from this company and its contacts will appear here as it happens."
        />
      </section>

      <CompanyPortalPanel
        companyId={company.id}
        companyName={company.name}
        contacts={contacts}
        rows={portalAccessRows}
        origin={portalOrigin}
        installed={portalInstalled}
        canManage={["owner", "admin", "manager"].includes(context.role)}
      />
      </div>
    </main>
  );
}
