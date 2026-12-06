import type { ProposalTotals } from "@/types/control/proposals";

type LineLike = {
  quantity: number | string;
  unit_price_cents: number;
};

/**
 * Compute subtotal / discount / tax / total for a proposal.
 * All money is integer cents. The discount percent applies to the
 * subtotal first; the tax rate (a percent) applies to what remains
 * after the discount: tax = (subtotal − discount) × taxRate / 100.
 */
export function computeProposalTotals(
  items: LineLike[],
  taxRate: number,
  discountPercent: number
): ProposalTotals {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(Number(item.quantity) * item.unit_price_cents),
    0
  );
  const discountCents = Math.round(
    (subtotalCents * Number(discountPercent || 0)) / 100
  );
  const taxableCents = subtotalCents - discountCents;
  const taxCents = Math.round((taxableCents * Number(taxRate || 0)) / 100);
  const totalCents = taxableCents + taxCents;
  return { subtotalCents, discountCents, taxCents, totalCents };
}

/**
 * Marker embedded in the description of a project created from a
 * proposal. Projects have no proposal column, so this marker is how a
 * proposal's project conversion is recorded and guarded against
 * duplicates: convertToProject refuses to run when a project in the
 * workspace already carries the marker for that proposal.
 */
export function proposalProjectMarker(proposalId: string): string {
  return `[proposal:${proposalId}]`;
}
