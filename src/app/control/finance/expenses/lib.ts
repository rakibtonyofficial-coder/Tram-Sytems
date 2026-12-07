// Shared types, constants and formatters for the Expenses module.
// Client-safe: no server imports, so both pages and actions can use it.

export type Expense = {
  id: string;
  workspace_id: string;
  title: string;
  category: string;
  amount_cents: number;
  currency: string;
  expense_date: string;
  vendor: string | null;
  payment_method: string;
  project_id: string | null;
  receipt_path: string | null;
  description: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export const EXPENSES_PATH = "/control/finance/expenses";

export const RECEIPTS_BUCKET = "project-files";
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // ~10 MB

export const CATEGORY_SUGGESTIONS = [
  "Software & Tools",
  "Marketing",
  "Travel",
  "Meals",
  "Office",
  "Contractor",
  "Hosting",
  "Other",
] as const;

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank", label: "Bank transfer" },
  { value: "mobile", label: "Mobile money" },
  { value: "other", label: "Other" },
] as const;

export const CURRENCIES = ["EUR", "USD", "BDT"] as const;

export function paymentMethodLabel(value: string): string {
  return (
    PAYMENT_METHODS.find((method) => method.value === value)?.label ?? value
  );
}

export function isPaymentMethod(value: string): boolean {
  return PAYMENT_METHODS.some((method) => method.value === value);
}

// Deterministic badge colour per category so the same category always
// gets the same colour across the list.
export function categoryBadgeClass(
  category: string,
  classes: Record<string, string>
): string {
  const palette = [
    classes.badgePurple,
    classes.badgeGreen,
    classes.badgeAmber,
    classes.badgeRed,
    classes.badge,
  ];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return `${classes.badge} ${palette[hash % palette.length]}`;
}

// expense_date is a plain DATE (YYYY-MM-DD); anchor it at UTC midnight
// so the rendered day never shifts with the server timezone.
export function formatExpenseDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function currentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}
