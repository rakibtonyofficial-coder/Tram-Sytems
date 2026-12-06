import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Company } from "@/types/control/crm";
import CrmHeader, { CrmNotReadyNotice } from "../crm-header";
import { createCompany } from "./actions";
import styles from "../crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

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
  const companies = (data ?? []) as Company[];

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

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / CRM"
        title="Companies"
        subtitle={`${companies.length} compan${companies.length === 1 ? "y" : "ies"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong saving that company. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        <form method="get" className={styles.toolbar}>
          <input
            className={styles.input}
            name="q"
            placeholder="Search companies..."
            defaultValue={params.q ?? ""}
            style={{ flex: "1 1 240px" }}
          />
          <button type="submit" className={styles.buttonSecondary}>
            Search
          </button>
        </form>

        {companies.length === 0 && !error ? (
          <div className={styles.empty}>
            No companies yet. Add the first business below, then link contacts to it.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Industry</th>
                  <th>Contacts</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Website</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <Link href={`/control/crm/companies/${company.id}`}>{company.name}</Link>
                    </td>
                    <td>{company.industry ?? "—"}</td>
                    <td>{contactCounts.get(company.id) ?? 0}</td>
                    <td>{company.email ?? "—"}</td>
                    <td>{company.phone ?? "—"}</td>
                    <td>{company.website ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Add a company</h2>
        <form action={createCompany}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Company name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Industry
              <input className={styles.input} name="industry" />
            </label>
            <label className={styles.field}>
              Website
              <input className={styles.input} name="website" placeholder="https://..." />
            </label>
            <label className={styles.field}>
              Email
              <input className={styles.input} name="email" type="email" />
            </label>
            <label className={styles.field}>
              Phone
              <input className={styles.input} name="phone" />
            </label>
            <label className={styles.field}>
              Address
              <input className={styles.input} name="address" />
            </label>
          </div>
          <label className={styles.field} style={{ marginBottom: 12 }}>
            Notes
            <textarea className={styles.textarea} name="notes" />
          </label>
          <button type="submit" className={styles.button}>
            Add company
          </button>
        </form>
      </section>
    </main>
  );
}
