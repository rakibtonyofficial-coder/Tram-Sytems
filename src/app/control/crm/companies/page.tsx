import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Company } from "@/types/control/crm";
import { CrmNotReadyNotice } from "../crm-header";
import { createCompany } from "./actions";
import {
  COMPANY_SIZES,
  COMPANY_STATUSES,
  toCompanyRow,
  type CompanyRow,
  type CompanyStatus,
} from "./types";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function statusBadgeClass(status: CompanyStatus): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "prospect":
      return `${styles.badge} ${styles.badgePurple}`;
    default:
      return styles.badge;
  }
}

function normalizedName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  let query = supabase
    .from("companies")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("name")
    .limit(200);

  if (params.q) {
    query = query.ilike("name", `%${params.q}%`);
  }

  const { data, error } = await query;
  const companies = ((data ?? []) as Company[]).map(toCompanyRow);

  // Duplicate detection: group the loaded list by normalised name; any
  // name shared by more than one company in the workspace is flagged.
  const nameCounts = new Map<string, number>();
  for (const company of companies) {
    const key = normalizedName(company.name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const isDuplicate = (company: CompanyRow) =>
    (nameCounts.get(normalizedName(company.name)) ?? 0) > 1;

  const { data: contactRows } = await supabase
    .from("contacts")
    .select("company_id")
    .eq("workspace_id", context.workspace.id)
    .not("company_id", "is", null);

  const contactCounts = new Map<string, number>();
  for (const row of contactRows ?? []) {
    if (row.company_id) {
      contactCounts.set(row.company_id, (contactCounts.get(row.company_id) ?? 0) + 1);
    }
  }

  const linkedContacts = Array.from(contactCounts.values()).reduce(
    (sum, count) => sum + count,
    0
  );

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / CRM</p>
          <h1 className={styles.title}>
            Companies, <em>organised.</em>
          </h1>
          <p className={styles.subtitle}>
            {companies.length} compan{companies.length === 1 ? "y" : "ies"} in{" "}
            {context.workspace.name} — the businesses behind your contacts and
            deals.
          </p>
        </div>
      </div>

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.error}>
          Something went wrong saving that company. Please check the fields and
          try again.
        </div>
      )}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Companies in view</p>
          <p className={styles.statValue}>{companies.length}</p>
          <p className={styles.statHint}>in {context.workspace.name}</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Linked contacts</p>
          <p className={styles.statValue}>{linkedContacts}</p>
          <p className={styles.statHint}>people tied to a company</p>
        </div>
      </div>

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <input
            className={`${styles.input} ${styles.grow}`}
            name="q"
            placeholder="Search companies..."
            defaultValue={params.q ?? ""}
          />
          <button
            type="submit"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
          >
            Search
          </button>
        </form>

        <div style={{ height: 18 }} />

        {companies.length === 0 && !error ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No companies yet</p>
            <p className={styles.emptyText}>
              Add the first business below, then link contacts to it.
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Industry</th>
                  <th>Size</th>
                  <th>Country</th>
                  <th>Contacts</th>
                  <th>Email</th>
                  <th>Phone</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <span className={styles.linkRow}>
                        <Link href={`/control/crm/companies/${company.id}`}>
                          {company.name}
                        </Link>
                        {isDuplicate(company) && (
                          <span
                            className={`${styles.badge} ${styles.badgeAmber}`}
                          >
                            Possible duplicate
                          </span>
                        )}
                      </span>
                    </td>
                    <td>
                      <span className={statusBadgeClass(company.status)}>
                        {company.status}
                      </span>
                    </td>
                    <td className={styles.cellMuted}>
                      {company.industry ?? "—"}
                    </td>
                    <td className={styles.cellMuted}>{company.size ?? "—"}</td>
                    <td className={styles.cellMuted}>
                      {company.country ?? "—"}
                    </td>
                    <td>
                      <span className={styles.cellStrong}>
                        {contactCounts.get(company.id) ?? 0}
                      </span>
                    </td>
                    <td className={styles.cellMuted}>{company.email ?? "—"}</td>
                    <td className={styles.cellMuted}>{company.phone ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add a company</h2>
        <p className={styles.panelHint}>
          Create the business first, then link contacts and deals to it.
        </p>
        <form action={createCompany} className={styles.form}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Company name *</span>
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Industry</span>
              <input className={styles.input} name="industry" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Website</span>
              <input
                className={styles.input}
                name="website"
                placeholder="https://..."
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Email</span>
              <input className={styles.input} name="email" type="email" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Phone</span>
              <input className={styles.input} name="phone" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Address</span>
              <input className={styles.input} name="address" />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span className={styles.label}>Status</span>
              <select
                className={styles.select}
                name="status"
                defaultValue="active"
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
              <select className={styles.select} name="size" defaultValue="">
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
              <input className={styles.input} name="country" />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Annual revenue</span>
              <input
                className={styles.input}
                name="annual_revenue"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
              />
            </label>
          </div>
          <label className={styles.field}>
            <span className={styles.label}>Notes</span>
            <textarea className={styles.textarea} name="notes" />
          </label>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Add company
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
