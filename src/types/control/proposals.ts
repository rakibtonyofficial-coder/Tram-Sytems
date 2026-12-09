export type ProposalStatus =
  | "draft"
  | "sent"
  | "viewed"
  | "accepted"
  | "rejected"
  | "expired";

export const PROPOSAL_STATUSES: ProposalStatus[] = [
  "draft",
  "sent",
  "viewed",
  "accepted",
  "rejected",
  "expired",
];

export type Proposal = {
  id: string;
  workspace_id: string;
  number: string;
  contact_id: string | null;
  company_id: string | null;
  deal_id: string | null;
  title: string;
  status: ProposalStatus;
  currency: string;
  tax_rate: number;
  discount_percent: number;
  terms: string | null;
  notes: string | null;
  issue_date: string;
  expiry_date: string | null;
  sent_at: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
  /** Sales Complete migration (20261210090000). Absent (undefined)
   *  until the migration runs — treat as false. */
  is_template?: boolean;
};

/** Line items store money as integer cents in unit_price_cents. */
export type ProposalItem = {
  id: string;
  workspace_id: string;
  proposal_id: string;
  product_id: string | null;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_cents: number;
  position: number;
  created_at: string;
};

/** All money figures for one proposal, in integer cents. */
export type ProposalTotals = {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
};

/** Shape returned by the get_public_proposal() RPC. */
export type PublicProposal = {
  id: string;
  number: string;
  title: string;
  status: ProposalStatus;
  currency: string;
  tax_rate: number;
  discount_percent: number;
  terms: string | null;
  notes: string | null;
  issue_date: string;
  expiry_date: string | null;
  workspace_name: string;
  contact_name: string | null;
  company_name: string | null;
  items: {
    name: string;
    description: string | null;
    quantity: number;
    unit_price_cents: number;
  }[];
};
