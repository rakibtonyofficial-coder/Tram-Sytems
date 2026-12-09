import Link from "next/link";
import { formatMoney } from "@/lib/control/invoicing";
import { computeProposalTotals } from "@/lib/control/proposals";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Proposal, ProposalStatus } from "@/types/control/proposals";
import {
  createProposal,
  createProposalFromTemplate,
  deleteProposal,
  duplicateProposal,
} from "./actions";
import {
  Building2,
  CalendarDays,
  CircleDot,
  FileText,
  Hash,
  Wallet,
} from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProposalRow = Proposal & {
  companies: { name: string } | null;
  contacts: { first_name: string; last_name: string | null } | null;
};

const CURRENCIES = ["EUR", "USD", "GBP", "BDT", "AED", "INR"];

const ERROR_MESSAGES: Record<string, string> = {
  "missing-title": "A proposal needs a title before it can be created.",
  "create-failed": "Something went wrong creating that proposal. Please check the fields and try again.",
  "duplicate-failed": "Something went wrong duplicating that proposal. Please try again.",
  "not-found": "That proposal no longer exists.",
  "templates-not-live":
    "Proposal templates arrive with the Sales Complete migration (20261210090000_sales_complete.sql). Run it in the Supabase SQL Editor, then try again.",
};

function proposalStatusBadgeClass(status: ProposalStatus): string {
  switch (status) {
    case "sent":
      return `${ui.badge} ${ui.badgePurple}`;
    case "viewed":
      return `${ui.badge} ${ui.badgeAmber}`;
    case "accepted":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "rejected":
      return `${ui.badge} ${ui.badgeRed}`;
    default:
      return ui.badge;
  }
}

function isOpen(status: ProposalStatus): boolean {
  return status === "draft" || status === "sent" || status === "viewed";
}

export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("proposals")
    .select("*, companies(name), contacts(first_name, last_name)")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);

  const allProposals = (data ?? []) as ProposalRow[];

  // Templates are proposal rows flagged is_template (Sales Complete
  // migration). Until that migration runs the flag is absent from
  // every row, so everything reads as a regular proposal and the
  // templates section below shows its not-live notice instead. The
  // probe query is how the page knows which world it is in.
  const { error: templateProbeError } = await supabase
    .from("proposals")
    .select("id")
    .eq("workspace_id", context.workspace.id)
    .eq("is_template", true)
    .limit(1);
  const templatesAvailable = !templateProbeError && !error;
  const templates = allProposals.filter((p) => p.is_template === true);
  const proposals = allProposals.filter((p) => p.is_template !== true);

  // Totals per proposal: one items query, grouped in memory.
  const { data: itemRows } = await supabase
    .from("proposal_items")
    .select("proposal_id, quantity, unit_price_cents")
    .eq("workspace_id", context.workspace.id);

  const itemsByProposal = new Map<
    string,
    { quantity: number; unit_price_cents: number }[]
  >();
  for (const row of itemRows ?? []) {
    const list = itemsByProposal.get(row.proposal_id) ?? [];
    list.push({
      quantity: Number(row.quantity),
      unit_price_cents: row.unit_price_cents,
    });
    itemsByProposal.set(row.proposal_id, list);
  }

  const totalFor = (proposal: ProposalRow): number =>
    computeProposalTotals(
      itemsByProposal.get(proposal.id) ?? [],
      Number(proposal.tax_rate),
      Number(proposal.discount_percent)
    ).totalCents;

  const draftCount = proposals.filter((p) => p.status === "draft").length;
  const awaitingCount = proposals.filter(
    (p) => p.status === "sent" || p.status === "viewed"
  ).length;
  const accepted = proposals.filter((p) => p.status === "accepted");
  const rejectedCount = proposals.filter((p) => p.status === "rejected").length;
  const acceptedValueCents = accepted.reduce(
    (sum, proposal) => sum + totalFor(proposal),
    0
  );
  const respondedCount = accepted.length + rejectedCount;
  const acceptanceRate =
    respondedCount > 0
      ? Math.round((accepted.length / respondedCount) * 100)
      : null;

  const [{ data: companies }, { data: contacts }] = await Promise.all([
    supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("name"),
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", context.workspace.id)
      .order("first_name"),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["create-failed"])
    : null;

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <FileText size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Proposals</h1>
        </div>
        <a href="#create-proposal" className={ui.btnPrimary}>
          Create proposal
        </a>
      </header>

      {error && (
        <div className={ui.notice}>
          The proposals tables are not live on Supabase yet. Run the sales
          migration (supabase/migrations/20261207002000_sales.sql) in the
          Supabase SQL Editor, then reload this page.
        </div>
      )}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      <p className={ui.summaryLine}>
        <strong>{draftCount}</strong> drafts ·{" "}
        <strong>{awaitingCount}</strong> awaiting response · Accepted value{" "}
        <strong>{formatMoney(acceptedValueCents)}</strong> (all currencies
        combined) · Acceptance rate{" "}
        <strong>
          {acceptanceRate === null ? "—" : `${acceptanceRate}%`}
        </strong>
      </p>

      {proposals.length === 0 && !error ? (
        <div className={ui.emptyPlain}>
          <p className={ui.emptyPlainTitle}>No proposals yet</p>
          <p className={ui.emptyPlainText}>
            Create a draft below — add line items, mark it sent, and share the
            public link so the client can accept it online.
          </p>
        </div>
      ) : (
        <div className={ui.dbWrap}>
          <table className={ui.dbTable}>
            <colgroup>
              <col style={{ minWidth: 100 }} />
              <col style={{ minWidth: 220 }} />
              <col style={{ minWidth: 160 }} />
              <col style={{ minWidth: 110 }} />
              <col style={{ minWidth: 110 }} />
              <col style={{ minWidth: 110 }} />
              <col style={{ minWidth: 120 }} />
              <col style={{ minWidth: 150 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className={ui.dbTh}>
                    <Hash size={13} /> Number
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <FileText size={13} /> Title
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <Building2 size={13} /> Client
                  </span>
                </th>
                <th style={{ textAlign: "right" }}>
                  <span className={ui.dbTh}>
                    <Wallet size={13} /> Total
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CircleDot size={13} /> Status
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CalendarDays size={13} /> Issued
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CalendarDays size={13} /> Expires
                  </span>
                </th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {proposals.map((proposal) => {
                const expired =
                  proposal.expiry_date !== null &&
                  proposal.expiry_date < today &&
                  isOpen(proposal.status);
                return (
                  <tr key={proposal.id}>
                    <td>
                      <Link href={`/control/sales/proposals/${proposal.id}`}>
                        {proposal.number}
                      </Link>
                    </td>
                    <td className={ui.cellStrong}>{proposal.title}</td>
                    <td>
                      {proposal.companies?.name ??
                        (proposal.contacts
                          ? contactName(proposal.contacts)
                          : "—")}
                    </td>
                    <td
                      className={`${ui.mono} ${ui.cellStrong}`}
                      style={{ textAlign: "right" }}
                    >
                      {formatMoney(totalFor(proposal), proposal.currency)}
                    </td>
                    <td>
                      <span
                        className={proposalStatusBadgeClass(proposal.status)}
                      >
                        {proposal.status}
                      </span>
                    </td>
                    <td className={ui.cellMuted}>{proposal.issue_date}</td>
                    <td className={ui.cellMuted}>
                      {proposal.expiry_date ?? "—"}
                      {expired && (
                        <span style={{ color: "#D92D20", display: "block" }}>
                          Past expiry
                        </span>
                      )}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          justifyContent: "flex-end",
                          alignItems: "center",
                        }}
                      >
                        <Link
                          href={`/control/sales/proposals/${proposal.id}`}
                          className={ui.btnQuiet}
                        >
                          View
                        </Link>
                        <form action={duplicateProposal}>
                          <input type="hidden" name="id" value={proposal.id} />
                          <button type="submit" className={ui.btnQuiet}>
                            Duplicate
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8} style={{ padding: 0, borderBottom: "none" }}>
                  <a href="#create-proposal" className={ui.ghostRow}>
                    New proposal
                  </a>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {!error && (
        <section className={ui.plainSection}>
          <h2 className={ui.plainSectionTitle}>Templates</h2>
          {!templatesAvailable ? (
            <div className={ui.notice}>
              Proposal templates arrive with the Sales Complete migration
              (supabase/migrations/20261210090000_sales_complete.sql). Run
              it in the Supabase SQL Editor to save proposals as reusable
              templates — everything else on this page already works.
            </div>
          ) : templates.length === 0 ? (
            <p className={ui.panelHint}>
              No templates yet. Open any proposal and choose “Save as
              template” — its title, line items, tax, discount and terms
              become a reusable starting point for the next proposal.
            </p>
          ) : (
            templates.map((template) => (
              <div
                key={template.id}
                className={ui.listRow}
                style={{ alignItems: "flex-start" }}
              >
                <div>
                  <span className={ui.cellStrong}>{template.title}</span>
                  <p className={ui.cardMeta} style={{ marginTop: 4 }}>
                    {(itemsByProposal.get(template.id) ?? []).length} items ·{" "}
                    {formatMoney(totalFor(template), template.currency)} ·{" "}
                    {template.currency}
                  </p>
                </div>
                <form
                  action={createProposalFromTemplate}
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <input type="hidden" name="template_id" value={template.id} />
                  <select
                    className={ui.quietSelect}
                    name="company_id"
                    defaultValue=""
                    aria-label="Company (optional)"
                  >
                    <option value="">No company</option>
                    {(companies ?? []).map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className={ui.quietSelect}
                    name="contact_id"
                    defaultValue=""
                    aria-label="Contact (optional)"
                  >
                    <option value="">No contact</option>
                    {(contacts ?? []).map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contactName(contact)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className={`${ui.btnPrimary} ${ui.btnSmall}`}
                  >
                    Use template
                  </button>
                  <Link
                    href={`/control/sales/proposals/${template.id}`}
                    className={ui.btnQuiet}
                  >
                    View
                  </Link>
                </form>
                <form action={deleteProposal}>
                  <input type="hidden" name="id" value={template.id} />
                  <button type="submit" className={ui.btnQuietDanger}>
                    Delete
                  </button>
                </form>
              </div>
            ))
          )}
        </section>
      )}

      <section
        className={ui.plainSection}
        id="create-proposal"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={ui.plainSectionTitle}>Create a proposal</h2>
        <p className={ui.panelHint}>
          Starts as a draft — add line items and terms on the next screen.
        </p>
        <form action={createProposal} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Title</span>
              <input
                className={ui.input}
                name="title"
                placeholder="Website redesign proposal"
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
              <span className={ui.label}>Currency</span>
              <select className={ui.select} name="currency" defaultValue="EUR">
                {CURRENCIES.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Create draft proposal
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
