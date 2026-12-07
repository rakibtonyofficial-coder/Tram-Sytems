import Link from "next/link";
import { formatMoney } from "@/lib/control/invoicing";
import { computeProposalTotals } from "@/lib/control/proposals";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Proposal, ProposalStatus } from "@/types/control/proposals";
import { createProposal, duplicateProposal } from "./actions";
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

  const proposals = (data ?? []) as ProposalRow[];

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
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Sales / Proposals</p>
          <h1 className={ui.title}>
            Proposals, <em>that close.</em>
          </h1>
          <p className={ui.subtitle}>
            {proposals.length} proposal{proposals.length === 1 ? "" : "s"} in{" "}
            {context.workspace.name}
          </p>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The proposals tables are not live on Supabase yet. Run the sales
          migration (supabase/migrations/20261207002000_sales.sql) in the
          Supabase SQL Editor, then reload this page.
        </div>
      )}
      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

      <div className={ui.stats}>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Drafts</p>
          <p className={ui.statValue}>{draftCount}</p>
          <p className={ui.statHint}>Still being prepared</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Awaiting response</p>
          <p className={ui.statValue}>{awaitingCount}</p>
          <p className={ui.statHint}>Sent or viewed, not yet answered</p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Accepted value</p>
          <p className={ui.statValue}>{formatMoney(acceptedValueCents)}</p>
          <p className={ui.statHint}>
            Totals of accepted proposals, all currencies combined
          </p>
        </div>
        <div className={ui.stat}>
          <p className={ui.statLabel}>Acceptance rate</p>
          <p className={ui.statValue}>
            {acceptanceRate === null ? "—" : `${acceptanceRate}%`}
          </p>
          <p className={ui.statHint}>Accepted out of answered proposals</p>
        </div>
      </div>

      {proposals.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No proposals yet</p>
          <p className={ui.emptyText}>
            Create a draft below — add line items, mark it sent, and share the
            public link so the client can accept it online.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Number</th>
                <th>Title</th>
                <th>Client</th>
                <th style={{ textAlign: "right" }}>Total</th>
                <th>Status</th>
                <th>Issued</th>
                <th>Expires</th>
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
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                        >
                          View
                        </Link>
                        <form action={duplicateProposal}>
                          <input type="hidden" name="id" value={proposal.id} />
                          <button
                            type="submit"
                            className={`${ui.btnGhost} ${ui.btnSmall}`}
                          >
                            Duplicate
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
        <h2 className={ui.panelTitle}>Create a proposal</h2>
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
