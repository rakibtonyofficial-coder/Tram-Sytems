import type { Company } from "@/types/control/crm";

// Company enrichment added by migration 20261207001000_crm_depth.sql.
// Kept local to the companies module so the shared CRM types stay
// untouched; rows are normalised through toCompanyRow() so pages behave
// gracefully before that migration is live (missing columns fall back
// to null / "active").

export const COMPANY_SIZES = [
  "1-10",
  "11-50",
  "51-200",
  "201-1000",
  "1000+",
] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const COMPANY_STATUSES = ["active", "inactive", "prospect"] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export type CompanyRow = Company & {
  size: string | null;
  annual_revenue: number | null;
  status: CompanyStatus;
  country: string | null;
};

type RawCompany = Company & {
  size?: string | null;
  annual_revenue?: number | string | null;
  status?: string | null;
  country?: string | null;
};

export function toCompanyRow(raw: RawCompany): CompanyRow {
  const revenue =
    raw.annual_revenue === null || raw.annual_revenue === undefined
      ? null
      : Number(raw.annual_revenue);
  return {
    ...raw,
    size: raw.size ?? null,
    annual_revenue:
      revenue !== null && Number.isFinite(revenue) ? revenue : null,
    status: (COMPANY_STATUSES as readonly string[]).includes(raw.status ?? "")
      ? (raw.status as CompanyStatus)
      : "active",
    country: raw.country ?? null,
  };
}
