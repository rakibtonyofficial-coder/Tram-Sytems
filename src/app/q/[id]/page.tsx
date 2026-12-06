import { notFound } from "next/navigation";
import { formatMoney } from "@/lib/control/invoicing";
import { computeProposalTotals } from "@/lib/control/proposals";
import { createClient } from "@/lib/supabase/server";
import type { PublicProposal } from "@/types/control/proposals";
import { respondToProposal } from "./actions";
import PrintButton from "./print-button";
import styles from "./proposal.module.css";

// Public proposal page: data comes only from the get_public_proposal RPC,
// which returns nothing for drafts and marks a 'sent' proposal 'viewed'
// when it is opened.
export const instant = false;

function stampClass(status: PublicProposal["status"]): string {
  if (status === "accepted") return styles.stampAccepted;
  if (status === "rejected") return styles.stampRejected;
  if (status === "sent" || status === "viewed") return styles.stampOpen;
  return styles.stampNeutral;
}

export default async function PublicProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ responded?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_public_proposal", { p_id: id });

  if (!data) notFound();
  const proposal = data as PublicProposal;

  const totals = computeProposalTotals(
    proposal.items ?? [],
    Number(proposal.tax_rate),
    Number(proposal.discount_percent)
  );
  const clientName = proposal.company_name ?? proposal.contact_name;
  const canRespond = proposal.status === "sent" || proposal.status === "viewed";

  return (
    <main className={styles.page}>
      <article className={styles.sheet}>
        <header className={styles.head}>
          <div>
            <p className={styles.docTitle}>{proposal.workspace_name}</p>
            <h1 className={styles.business}>Proposal</h1>
            <p className={styles.proposalTitle}>{proposal.title}</p>
            {clientName && (
              <p style={{ margin: "6px 0 0", fontSize: 14 }}>
                Prepared for: {clientName}
                {proposal.company_name && proposal.contact_name
                  ? ` (${proposal.contact_name})`
                  : ""}
              </p>
            )}
          </div>
          <div>
            <p className={styles.number}>{proposal.number}</p>
            <p style={{ textAlign: "right", margin: "10px 0 0" }}>
              <span className={`${styles.stamp} ${stampClass(proposal.status)}`}>
                {proposal.status}
              </span>
            </p>
            <p
              style={{ textAlign: "right", margin: "14px 0 0" }}
              className={styles.noPrint}
            >
              <PrintButton />
            </p>
          </div>
        </header>

        {query.responded === "accepted" ? (
          <div className={`${styles.banner} ${styles.bannerAccepted}`}>
            Thank you — you have accepted this proposal. {proposal.workspace_name}{" "}
            will be in touch about the next steps.
          </div>
        ) : query.responded === "rejected" ? (
          <div className={`${styles.banner} ${styles.bannerRejected}`}>
            Thank you for letting us know. This proposal has been marked as
            declined.
          </div>
        ) : proposal.status === "accepted" ? (
          <div className={`${styles.banner} ${styles.bannerAccepted}`}>
            This proposal was accepted. Thank you — {proposal.workspace_name}{" "}
            will be in touch about the next steps.
          </div>
        ) : proposal.status === "rejected" ? (
          <div className={`${styles.banner} ${styles.bannerRejected}`}>
            This proposal was declined.
          </div>
        ) : proposal.status === "expired" ? (
          <div className={`${styles.banner} ${styles.bannerNeutral}`}>
            This proposal has expired. Please contact {proposal.workspace_name}{" "}
            if you would like an updated version.
          </div>
        ) : null}

        <dl className={styles.meta}>
          <div>
            <dt>Issue date</dt>
            <dd>{proposal.issue_date}</dd>
          </div>
          {proposal.expiry_date && (
            <div>
              <dt>Valid until</dt>
              <dd>{proposal.expiry_date}</dd>
            </div>
          )}
          <div>
            <dt>Currency</dt>
            <dd>{proposal.currency}</dd>
          </div>
        </dl>

        <table className={styles.table}>
          <thead>
            <tr>
              <th>Item</th>
              <th className={styles.num}>Qty</th>
              <th className={styles.num}>Unit price</th>
              <th className={styles.num}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {(proposal.items ?? []).map((item, index) => (
              <tr key={index}>
                <td>
                  {item.name}
                  {item.description && (
                    <div className={styles.itemDescription}>{item.description}</div>
                  )}
                </td>
                <td className={styles.num}>{Number(item.quantity)}</td>
                <td className={styles.num}>
                  {formatMoney(item.unit_price_cents, proposal.currency)}
                </td>
                <td className={styles.num}>
                  {formatMoney(
                    Math.round(Number(item.quantity) * item.unit_price_cents),
                    proposal.currency
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className={styles.totals}>
          <p>
            <span>Subtotal</span>
            <span>{formatMoney(totals.subtotalCents, proposal.currency)}</span>
          </p>
          {totals.discountCents > 0 && (
            <p>
              <span>Discount ({Number(proposal.discount_percent)}%)</span>
              <span>−{formatMoney(totals.discountCents, proposal.currency)}</span>
            </p>
          )}
          {totals.taxCents > 0 && (
            <p>
              <span>Tax ({Number(proposal.tax_rate)}%)</span>
              <span>{formatMoney(totals.taxCents, proposal.currency)}</span>
            </p>
          )}
          <p className={styles.grand}>
            <span>Total</span>
            <span>{formatMoney(totals.totalCents, proposal.currency)}</span>
          </p>
        </div>

        {proposal.notes && (
          <>
            <h2 className={styles.sectionTitle}>Notes</h2>
            <p className={styles.bodyText}>{proposal.notes}</p>
          </>
        )}

        {proposal.terms && (
          <>
            <h2 className={styles.sectionTitle}>Terms &amp; conditions</h2>
            <p className={styles.bodyText}>{proposal.terms}</p>
          </>
        )}

        {canRespond && (
          <div className={`${styles.respond} ${styles.noPrint}`}>
            <p className={styles.respondText}>
              Happy with this proposal? Accept it below and{" "}
              {proposal.workspace_name} will take it from there. Accepting is
              recorded with a timestamp.
            </p>
            <form action={respondToProposal}>
              <input type="hidden" name="id" value={proposal.id} />
              <input type="hidden" name="response" value="accept" />
              <button type="submit" className={`${styles.btn} ${styles.btnAccept}`}>
                Accept proposal
              </button>
            </form>
            <form action={respondToProposal}>
              <input type="hidden" name="id" value={proposal.id} />
              <input type="hidden" name="response" value="reject" />
              <button type="submit" className={`${styles.btn} ${styles.btnReject}`}>
                Decline
              </button>
            </form>
            {query.error && (
              <p className={styles.errorNote}>
                Something went wrong recording your response. Please try again,
                or contact {proposal.workspace_name} directly.
              </p>
            )}
          </div>
        )}
      </article>
    </main>
  );
}
