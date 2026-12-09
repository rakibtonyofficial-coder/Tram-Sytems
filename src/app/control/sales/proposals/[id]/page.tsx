import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney } from "@/lib/control/invoicing";
import {
  computeProposalTotals,
  proposalProjectMarker,
} from "@/lib/control/proposals";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Product } from "@/types/control/invoicing";
import type {
  Proposal,
  ProposalItem,
  ProposalStatus,
} from "@/types/control/proposals";
import {
  addProposalItem,
  convertToDeal,
  convertToProject,
  deleteProposal,
  duplicateProposal,
  markProposalSent,
  removeProposalItem,
  saveProposalAsTemplate,
  updateProposal,
} from "../actions";
import ui from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type ProposalRow = Proposal & {
  companies: { id: string; name: string } | null;
  contacts: { id: string; first_name: string; last_name: string | null } | null;
};

const CURRENCIES = ["EUR", "USD", "GBP", "BDT", "AED", "INR"];

const ERROR_MESSAGES: Record<string, string> = {
  "missing-title": "A proposal needs a title.",
  "update-failed": "Something went wrong saving that change. Please try again.",
  "not-editable": "Only draft proposals can be edited — this one has already been sent.",
  "not-draft": "That action is only available while the proposal is a draft.",
  "item-missing-name": "A line item needs a name — pick a product or type one in.",
  "item-failed": "Something went wrong adding that line item. Please try again.",
  "delete-failed": "Something went wrong deleting that proposal. Please try again.",
  "not-accepted": "Only an accepted proposal can be converted.",
  "already-converted": "This proposal has already been converted — one conversion per proposal.",
  "no-pipeline": "There is no sales pipeline in this workspace yet. Create one before converting.",
  "convert-failed": "Something went wrong converting this proposal. Please try again.",
  "templates-not-live":
    "Proposal templates arrive with the Sales Complete migration (20261210090000_sales_complete.sql). Run it in the Supabase SQL Editor, then try again.",
  "already-template": "This proposal is already saved as a template.",
  "is-template": "Templates are starting points, not client documents — use the template to create a proposal, then send that.",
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

export default async function ProposalDetailPage({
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

  const { data: proposalData } = await supabase
    .from("proposals")
    .select("*, companies(id, name), contacts(id, first_name, last_name)")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!proposalData) notFound();
  const proposal = proposalData as ProposalRow;

  const [
    { data: itemsData },
    { data: productsData },
    { data: companies },
    { data: contacts },
    { data: convertedProject },
  ] = await Promise.all([
    supabase
      .from("proposal_items")
      .select("*")
      .eq("proposal_id", id)
      .eq("workspace_id", workspaceId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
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
      .select("id")
      .eq("workspace_id", workspaceId)
      .ilike("description", `%${proposalProjectMarker(id)}%`)
      .limit(1)
      .maybeSingle(),
  ]);

  const items = (itemsData ?? []) as ProposalItem[];
  const products = (productsData ?? []) as Product[];
  const totals = computeProposalTotals(
    items,
    Number(proposal.tax_rate),
    Number(proposal.discount_percent)
  );

  const isDraft = proposal.status === "draft";
  const isTemplate = proposal.is_template === true;
  const isAccepted = proposal.status === "accepted";
  const convertedProjectId = convertedProject?.id ?? null;
  const clientName =
    proposal.companies?.name ??
    (proposal.contacts ? contactName(proposal.contacts) : "No client linked");
  const publicPath = `/q/${proposal.id}`;
  const today = new Date().toISOString().slice(0, 10);
  const expired =
    proposal.expiry_date !== null &&
    proposal.expiry_date < today &&
    isOpen(proposal.status);
  const errorMessage = query.error
    ? (ERROR_MESSAGES[query.error] ?? ERROR_MESSAGES["update-failed"])
    : null;

  return (
    <main className={ui.page}>
      <div className={ui.docWrap}>
      <Link href="/control/sales/proposals" className={ui.docBack}>
        ← All proposals
      </Link>
      <h1 className={ui.docTitle} style={{ marginTop: 14 }}>
        {proposal.title}
      </h1>
      <p className={ui.docSubtitle}>
        {proposal.number} · {clientName}
      </p>
      <div className={ui.docActions}>
        <span className={proposalStatusBadgeClass(proposal.status)}>
          {proposal.status}
        </span>
        {isTemplate && (
          <span className={`${ui.badge} ${ui.badgeAmber}`}>Template</span>
        )}
      </div>
      {isTemplate && (
        <div className={ui.notice}>
          This is a proposal template — a reusable starting point, not a
          client document. Create real proposals from it in the Templates
          section of the proposals list; it is never sent to a client.
        </div>
      )}

      {errorMessage && <div className={ui.error}>{errorMessage}</div>}

        <div style={{ display: "flex", flexDirection: "column" }}>
          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>Details</h2>
            {isDraft ? (
              <>
                <p className={ui.panelHint}>
                  Client, dates, tax, discount and terms for this proposal.
                </p>
                <form action={updateProposal} className={ui.form}>
                  <input type="hidden" name="id" value={proposal.id} />
                  <label className={ui.field}>
                    <span className={ui.label}>Title</span>
                    <input
                      className={ui.input}
                      name="title"
                      defaultValue={proposal.title}
                      required
                    />
                  </label>
                  <div className={ui.formRow}>
                    <label className={ui.field}>
                      <span className={ui.label}>Company</span>
                      <select
                        className={ui.select}
                        name="company_id"
                        defaultValue={proposal.company_id ?? ""}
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
                        defaultValue={proposal.contact_id ?? ""}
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
                      <span className={ui.label}>Currency</span>
                      <select
                        className={ui.select}
                        name="currency"
                        defaultValue={proposal.currency}
                      >
                        {CURRENCIES.includes(proposal.currency) ? null : (
                          <option value={proposal.currency}>
                            {proposal.currency}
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
                      <span className={ui.label}>Issue date</span>
                      <input
                        className={ui.input}
                        name="issue_date"
                        type="date"
                        defaultValue={proposal.issue_date}
                      />
                    </label>
                    <label className={ui.field}>
                      <span className={ui.label}>Expiry date</span>
                      <input
                        className={ui.input}
                        name="expiry_date"
                        type="date"
                        defaultValue={proposal.expiry_date ?? ""}
                      />
                    </label>
                    <label className={ui.field}>
                      <span className={ui.label}>Tax rate %</span>
                      <input
                        className={ui.input}
                        name="tax_rate"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={proposal.tax_rate}
                      />
                    </label>
                    <label className={ui.field}>
                      <span className={ui.label}>Discount %</span>
                      <input
                        className={ui.input}
                        name="discount_percent"
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        defaultValue={proposal.discount_percent}
                      />
                    </label>
                  </div>
                  <label className={ui.field}>
                    <span className={ui.label}>Terms &amp; conditions</span>
                    <textarea
                      className={ui.textarea}
                      name="terms"
                      defaultValue={proposal.terms ?? ""}
                      placeholder="Payment schedule, validity, what's included..."
                    />
                  </label>
                  <label className={ui.field}>
                    <span className={ui.label}>Notes</span>
                    <textarea
                      className={ui.textarea}
                      name="notes"
                      defaultValue={proposal.notes ?? ""}
                      placeholder="Internal notes — also shown on the public page"
                    />
                  </label>
                  <div>
                    <button type="submit" className={ui.btnPrimary}>
                      Save details
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <p className={ui.panelHint}>
                  This proposal has been sent, so it is read-only — the client
                  always sees exactly the version they received.
                </p>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Title</span>
                  <span className={ui.cellStrong}>{proposal.title}</span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Client</span>
                  <span>{clientName}</span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Currency</span>
                  <span className={ui.mono}>{proposal.currency}</span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Issue date</span>
                  <span>{proposal.issue_date}</span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Expiry date</span>
                  <span>
                    {proposal.expiry_date ?? "—"}
                    {expired && (
                      <span style={{ color: "#D92D20" }}> · Past expiry</span>
                    )}
                  </span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Tax rate</span>
                  <span>{Number(proposal.tax_rate)}%</span>
                </div>
                <div className={ui.listRow}>
                  <span className={ui.cellMuted}>Discount</span>
                  <span>{Number(proposal.discount_percent)}%</span>
                </div>
                {proposal.terms && (
                  <>
                    <hr className={ui.divider} />
                    <h3 className={ui.panelTitle}>Terms &amp; conditions</h3>
                    <p style={{ whiteSpace: "pre-wrap" }}>{proposal.terms}</p>
                  </>
                )}
                {proposal.notes && (
                  <>
                    <hr className={ui.divider} />
                    <h3 className={ui.panelTitle}>Notes</h3>
                    <p style={{ whiteSpace: "pre-wrap" }}>{proposal.notes}</p>
                  </>
                )}
              </>
            )}
          </section>

          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>Line items</h2>
            <p className={ui.docSectionHint}>What this proposal offers and charges for.</p>
            {items.length === 0 ? (
              <p className={ui.cellMuted}>No line items yet.</p>
            ) : (
              <div className={ui.dbWrap}>
              <table className={ui.dbTable}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th style={{ textAlign: "right" }}>Qty</th>
                    <th style={{ textAlign: "right" }}>Unit price</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                    {isDraft && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <span className={ui.cellStrong}>{item.name}</span>
                        {item.description && (
                          <div className={ui.cellMuted}>{item.description}</div>
                        )}
                      </td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {Number(item.quantity)}
                      </td>
                      <td className={ui.mono} style={{ textAlign: "right" }}>
                        {formatMoney(item.unit_price_cents, proposal.currency)}
                      </td>
                      <td
                        className={`${ui.mono} ${ui.cellStrong}`}
                        style={{ textAlign: "right" }}
                      >
                        {formatMoney(
                          Math.round(Number(item.quantity) * item.unit_price_cents),
                          proposal.currency
                        )}
                      </td>
                      {isDraft && (
                        <td style={{ textAlign: "right" }}>
                          <form action={removeProposalItem}>
                            <input type="hidden" name="proposal_id" value={proposal.id} />
                            <input type="hidden" name="item_id" value={item.id} />
                            <button
                              type="submit"
                              className={ui.btnQuietDanger}
                            >
                              Remove
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            {isDraft && (
              <form action={addProposalItem} className={ui.form} style={{ marginTop: 18 }}>
                <input type="hidden" name="proposal_id" value={proposal.id} />
                <div className={ui.formRow}>
                  <label className={ui.field}>
                    <span className={ui.label}>Product (fills name &amp; price)</span>
                    <select className={ui.select} name="product_id" defaultValue="">
                      <option value="">Custom item</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} — {formatMoney(product.price_cents, product.currency)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={ui.field}>
                    <span className={ui.label}>Name</span>
                    <input
                      className={ui.input}
                      name="name"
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
                <label className={ui.field}>
                  <span className={ui.label}>Description</span>
                  <input
                    className={ui.input}
                    name="description"
                    placeholder="Optional detail shown under the item name"
                  />
                </label>
                <div>
                  <button type="submit" className={ui.btnGhost}>
                    Add item
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>
              Status{" "}
              <span className={proposalStatusBadgeClass(proposal.status)}>
                {proposal.status}
              </span>
            </h2>
            <p className={ui.panelHint}>
              {isTemplate
                ? "Templates stay in draft — shape the content here, then create real proposals from it in the proposals list."
                : isDraft
                  ? "Prepare the proposal, then mark it sent to activate the client link."
                  : "This proposal is live for the client at the public link below."}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {isDraft && !isTemplate && (
                <form action={markProposalSent}>
                  <input type="hidden" name="id" value={proposal.id} />
                  <button type="submit" className={`${ui.btnPrimary} ${ui.btnSmall}`}>
                    Mark as sent
                  </button>
                </form>
              )}
              <form action={duplicateProposal}>
                <input type="hidden" name="id" value={proposal.id} />
                <button type="submit" className={ui.btnQuiet}>
                  Duplicate
                </button>
              </form>
              {!isTemplate && (
                <form action={saveProposalAsTemplate}>
                  <input type="hidden" name="id" value={proposal.id} />
                  <button type="submit" className={ui.btnQuiet}>
                    Save as template
                  </button>
                </form>
              )}
              {isDraft && (
                <form action={deleteProposal}>
                  <input type="hidden" name="id" value={proposal.id} />
                  <button type="submit" className={ui.btnQuietDanger}>
                    Delete
                  </button>
                </form>
              )}
            </div>

            {isAccepted && (
              <>
                <hr className={ui.divider} />
                <h3 className={ui.panelTitle}>Convert</h3>
                {proposal.deal_id ? (
                  <p className={ui.panelHint}>
                    Converted to a deal.{" "}
                    <Link href={`/control/pipeline/${proposal.deal_id}`}>
                      Open the deal →
                    </Link>
                  </p>
                ) : convertedProjectId ? (
                  <p className={ui.panelHint}>
                    Converted to a project.{" "}
                    <Link href={`/control/projects/${convertedProjectId}`}>
                      Open the project →
                    </Link>
                  </p>
                ) : (
                  <>
                    <p className={ui.panelHint}>
                      Turn this accepted proposal into tracked work — one
                      conversion per proposal.
                    </p>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <form action={convertToDeal}>
                        <input type="hidden" name="id" value={proposal.id} />
                        <button type="submit" className={`${ui.btnPrimary} ${ui.btnSmall}`}>
                          Convert to deal
                        </button>
                      </form>
                      <form action={convertToProject}>
                        <input type="hidden" name="id" value={proposal.id} />
                        <button type="submit" className={ui.btnQuiet}>
                          Convert to project
                        </button>
                      </form>
                    </div>
                  </>
                )}
              </>
            )}

            <hr className={ui.divider} />

            <h3 className={ui.panelTitle}>Client link</h3>
            {isTemplate ? (
              <p className={ui.panelHint}>
                Templates have no client link. Create a proposal from this
                template in the proposals list, then mark that proposal as
                sent to activate its link.
              </p>
            ) : isDraft ? (
              <p className={ui.panelHint}>
                The public link activates when you mark this proposal as sent.
                “Sent” means the link is live — share it with the client
                yourself; no email is sent automatically.
              </p>
            ) : (
              <>
                <p className={ui.panelHint}>
                  Anyone with this link can view the proposal and accept or
                  decline it.
                </p>
                <input
                  className={`${ui.input} ${ui.mono}`}
                  readOnly
                  value={publicPath}
                  style={{ width: "100%" }}
                />
              </>
            )}

            {(proposal.sent_at || proposal.responded_at) && (
              <>
                <hr className={ui.divider} />
                {proposal.sent_at && (
                  <div className={ui.listRow}>
                    <span className={ui.cellMuted}>Marked sent</span>
                    <span>{new Date(proposal.sent_at).toLocaleString()}</span>
                  </div>
                )}
                {proposal.responded_at && (
                  <div className={ui.listRow}>
                    <span className={ui.cellMuted}>Client responded</span>
                    <span>{new Date(proposal.responded_at).toLocaleString()}</span>
                  </div>
                )}
              </>
            )}
          </section>

          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>Totals</h2>
            <p className={ui.docSectionHint}>
              Calculated from the line items, discount and tax.
            </p>
            <div className={ui.listRow}>
              <span className={ui.cellMuted}>Subtotal</span>
              <span className={ui.mono}>
                {formatMoney(totals.subtotalCents, proposal.currency)}
              </span>
            </div>
            {totals.discountCents > 0 && (
              <div className={ui.listRow}>
                <span className={ui.cellMuted}>
                  Discount ({Number(proposal.discount_percent)}%)
                </span>
                <span className={ui.mono}>
                  −{formatMoney(totals.discountCents, proposal.currency)}
                </span>
              </div>
            )}
            {totals.taxCents > 0 && (
              <div className={ui.listRow}>
                <span className={ui.cellMuted}>
                  Tax ({Number(proposal.tax_rate)}%)
                </span>
                <span className={ui.mono}>
                  {formatMoney(totals.taxCents, proposal.currency)}
                </span>
              </div>
            )}
            <div className={ui.listRow}>
              <span className={ui.cellStrong} style={{ fontSize: 15 }}>
                Total
              </span>
              <span
                className={`${ui.mono} ${ui.cellStrong}`}
                style={{ fontSize: 20, color: "#B42318" }}
              >
                {formatMoney(totals.totalCents, proposal.currency)}
              </span>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
