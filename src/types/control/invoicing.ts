export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "void";

export const INVOICE_STATUSES: InvoiceStatus[] = [
  "draft",
  "sent",
  "paid",
  "overdue",
  "void",
];

export type Product = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Invoice = {
  id: string;
  workspace_id: string;
  company_id: string | null;
  contact_id: string | null;
  number: string;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  notes: string | null;
  tax_rate: number;
  currency: string;
  created_at: string;
  updated_at: string;
};

export type InvoiceItem = {
  id: string;
  workspace_id: string;
  invoice_id: string;
  product_id: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  created_at: string;
};

export type Payment = {
  id: string;
  workspace_id: string;
  invoice_id: string;
  amount_cents: number;
  method: string;
  reference: string | null;
  paid_at: string;
  created_at: string;
};

/** All money figures for one invoice, in integer cents. */
export type InvoiceTotals = {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
};

/** Shape returned by the get_public_invoice() RPC. */
export type PublicInvoice = {
  id: string;
  number: string;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  currency: string;
  tax_rate: number;
  notes: string | null;
  workspace_name: string;
  company_name: string | null;
  contact_name: string | null;
  items: {
    description: string;
    quantity: number;
    unit_price_cents: number;
  }[];
  payments_total_cents: number;
};
