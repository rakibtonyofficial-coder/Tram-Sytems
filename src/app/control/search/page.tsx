import Link from "next/link";
import {
  computeInvoiceTotals,
  effectiveInvoiceStatus,
} from "@/lib/control/invoicing";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { InvoiceStatus } from "@/types/control/invoicing";
import ui from "../ui/ui.module.css";
import RecentSearches from "./recent-searches";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const PER_CATEGORY_LIMIT = 8;
const MIN_QUERY_LENGTH = 2;

const linkStyle = {
  color: "var(--tc-purple-light)",
  fontWeight: 600,
  textDecoration: "none",
} as const;

/**
 * Build a safe ILIKE pattern from raw user input: strip characters that
 * would break PostgREST's .or() filter grammar (double quotes, backslashes,
 * commas, parentheses) and escape the LIKE wildcards % and _ so they are
 * matched literally.
 */
function likePattern(raw: string): string {
  const cleaned = raw.replace(/["\\,()]/g, " ").replace(/\s+/g, " ").trim();
  const escaped = cleaned.replace(/[%_]/g, (ch) => `\\${ch}`);
  return `%${escaped}%`;
}

type ResultRow = {
  id: string;
  href: string;
  primary: string;
  secondary: string;
};

type ResultSection = {
  key: string;
  label: string;
  badgeCls: string;
  rows: ResultRow[];
};

function joinParts(parts: (string | null | undefined)[]): string {
  return parts.filter((part) => part && part.trim() !== "").join(" · ");
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();

  const searchForm = (
    <form method="get" action="/control/search" className={ui.toolbar}>
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder="Search contacts, companies, deals, projects, tasks, invoices, docs…"
        className={`${ui.input} ${ui.grow}`}
        style={{ padding: "14px 18px", fontSize: 14 }}
        autoFocus={q === ""}
      />
      <button
        type="submit"
        className={ui.btnPrimary}
        style={{ padding: "13px 22px" }}
      >
        Search
      </button>
    </form>
  );

  // Landing state: no (or too-short) query — form + recent searches only,
  // no database queries.
  if (q.length < MIN_QUERY_LENGTH) {
    return (
      <div className={ui.page}>
        <header className={ui.header}>
          <div>
            <p className={ui.kicker}>Global Search</p>
            <h1 className={ui.title}>
              Search, <em>everything.</em>
            </h1>
            <p className={ui.subtitle}>
              One search across contacts, companies, deals, projects, tasks,
              invoices and workspace docs in this workspace.
              {q.length > 0
                ? " Type at least 2 characters to search."
                : ""}
            </p>
          </div>
        </header>

        {searchForm}

        <RecentSearches />
      </div>
    );
  }

  // Results state — every query is scoped to the verified workspace.
  const { workspace } = await getWorkspaceContext();
  const supabase = await createClient();
  const pattern = likePattern(q);

  const [
    contactsRes,
    companiesRes,
    dealsRes,
    projectsRes,
    tasksRes,
    invoicesRes,
    docsRes,
  ] = await Promise.all([
      supabase
        .from("contacts")
        .select("id, first_name, last_name, email, phone, lifecycle_stage, job_title")
        .eq("workspace_id", workspace.id)
        .or(
          `first_name.ilike."${pattern}",last_name.ilike."${pattern}",email.ilike."${pattern}",phone.ilike."${pattern}"`
        )
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      supabase
        .from("companies")
        .select("id, name, email, phone, industry")
        .eq("workspace_id", workspace.id)
        .or(`name.ilike."${pattern}",email.ilike."${pattern}"`)
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      supabase
        .from("deals")
        .select("id, title, status, value, currency")
        .eq("workspace_id", workspace.id)
        .ilike("title", pattern)
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      supabase
        .from("projects")
        .select("id, name, status")
        .eq("workspace_id", workspace.id)
        .ilike("name", pattern)
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      supabase
        .from("tasks")
        .select("id, title, status, project_id")
        .eq("workspace_id", workspace.id)
        .ilike("title", pattern)
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      supabase
        .from("invoices")
        .select("id, number, status, currency, tax_rate, due_date")
        .eq("workspace_id", workspace.id)
        .ilike("number", pattern)
        .order("created_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
      // Workspace docs (20261210120000): until that migration
      // runs this query errors and the Docs section simply
      // stays empty — every other source is unaffected.
      supabase
        .from("workspace_docs")
        .select("id, title, icon, updated_at")
        .eq("workspace_id", workspace.id)
        .is("archived_at", null)
        .ilike("title", pattern)
        .order("updated_at", { ascending: false })
        .limit(PER_CATEGORY_LIMIT),
    ]);

  // Invoice results show the effective status derived from the
  // money (the one rule — see effectiveInvoiceStatus), so the
  // matched invoices' items and payments are fetched to compute
  // their totals. Bounded by PER_CATEGORY_LIMIT matches.
  const derivedInvoiceStatus = new Map<string, InvoiceStatus>();
  const matchedInvoices = invoicesRes.data ?? [];
  if (matchedInvoices.length > 0) {
    const matchedIds = matchedInvoices.map((invoice) => invoice.id);
    const [{ data: itemRows }, { data: paymentRows }] = await Promise.all([
      supabase
        .from("invoice_items")
        .select("invoice_id, quantity, unit_price_cents")
        .eq("workspace_id", workspace.id)
        .in("invoice_id", matchedIds),
      supabase
        .from("payments")
        .select("invoice_id, amount_cents")
        .eq("workspace_id", workspace.id)
        .in("invoice_id", matchedIds),
    ]);
    const itemsByInvoice = new Map<
      string,
      { quantity: number; unit_price_cents: number }[]
    >();
    for (const row of itemRows ?? []) {
      const list = itemsByInvoice.get(row.invoice_id) ?? [];
      list.push({
        quantity: Number(row.quantity),
        unit_price_cents: row.unit_price_cents,
      });
      itemsByInvoice.set(row.invoice_id, list);
    }
    const paidByInvoice = new Map<string, number>();
    for (const row of paymentRows ?? []) {
      paidByInvoice.set(
        row.invoice_id,
        (paidByInvoice.get(row.invoice_id) ?? 0) + row.amount_cents
      );
    }
    for (const invoice of matchedInvoices) {
      const totals = computeInvoiceTotals(
        itemsByInvoice.get(invoice.id) ?? [],
        Number(invoice.tax_rate),
        paidByInvoice.get(invoice.id) ?? 0
      );
      derivedInvoiceStatus.set(
        invoice.id,
        effectiveInvoiceStatus(
          invoice.status as InvoiceStatus,
          totals,
          invoice.due_date
        )
      );
    }
  }

  const sections: ResultSection[] = [
    {
      key: "contacts",
      label: "Contacts",
      badgeCls: `${ui.badge} ${ui.badgePurple}`,
      rows: (contactsRes.data ?? []).map((contact) => ({
        id: contact.id,
        href: `/control/crm/contacts/${contact.id}`,
        primary: joinParts([contact.first_name, contact.last_name]) || "Unnamed contact",
        secondary: joinParts([
          contact.lifecycle_stage,
          contact.job_title,
          contact.email,
          contact.phone,
        ]),
      })),
    },
    {
      key: "companies",
      label: "Companies",
      badgeCls: `${ui.badge} ${ui.badgeGreen}`,
      rows: (companiesRes.data ?? []).map((company) => ({
        id: company.id,
        href: `/control/crm/companies/${company.id}`,
        primary: company.name,
        secondary: joinParts([company.industry, company.email, company.phone]),
      })),
    },
    {
      key: "deals",
      label: "Deals",
      badgeCls: `${ui.badge} ${ui.badgeAmber}`,
      rows: (dealsRes.data ?? []).map((deal) => ({
        id: deal.id,
        href: `/control/pipeline/${deal.id}`,
        primary: deal.title,
        secondary: joinParts([
          deal.status,
          `${deal.currency} ${Number(deal.value).toLocaleString()}`,
        ]),
      })),
    },
    {
      key: "projects",
      label: "Projects",
      badgeCls: ui.badge,
      rows: (projectsRes.data ?? []).map((project) => ({
        id: project.id,
        href: `/control/projects/${project.id}`,
        primary: project.name,
        secondary: joinParts([project.status.replace(/_/g, " ")]),
      })),
    },
    {
      key: "tasks",
      label: "Tasks",
      badgeCls: ui.badge,
      rows: (tasksRes.data ?? []).map((task) => ({
        id: task.id,
        href: task.project_id
          ? `/control/projects/${task.project_id}/tasks/${task.id}`
          : "/control/tasks",
        primary: task.title,
        secondary: joinParts([task.status.replace(/_/g, " ")]),
      })),
    },
    {
      key: "docs",
      label: "Docs",
      badgeCls: ui.badge,
      rows: (docsRes.data ?? []).map((doc) => ({
        id: doc.id,
        href: `/control/docs-files/${doc.id}`,
        primary: doc.icon ? `${doc.icon} ${doc.title}` : doc.title,
        secondary: joinParts([
          "Workspace doc",
          `Updated ${String(doc.updated_at).slice(0, 10)}`,
        ]),
      })),
    },
    {
      key: "invoices",
      label: "Invoices",
      badgeCls: `${ui.badge} ${ui.badgeRed}`,
      rows: (invoicesRes.data ?? []).map((invoice) => ({
        id: invoice.id,
        href: `/control/invoices/${invoice.id}`,
        primary: invoice.number,
        secondary: joinParts([
          derivedInvoiceStatus.get(invoice.id) ?? invoice.status,
          invoice.currency,
        ]),
      })),
    },
  ];

  const visibleSections = sections.filter((section) => section.rows.length > 0);
  const total = sections.reduce((sum, section) => sum + section.rows.length, 0);

  return (
    <div className={ui.page}>
      <RecentSearches record={q} />

      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Global Search</p>
          <h1 className={ui.title}>
            Results for <em>{q}</em>
          </h1>
          <p className={ui.subtitle}>
            {total} {total === 1 ? "result" : "results"} in {workspace.name} —
            up to {PER_CATEGORY_LIMIT} per category.
          </p>
        </div>
      </header>

      {searchForm}

      {visibleSections.length === 0 ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No results for &lsquo;{q}&rsquo;</p>
          <p className={ui.emptyText}>
            Nothing in contacts, companies, deals, projects, tasks, invoices
            or docs matches that search. Try a name, email, phone number,
            invoice number or doc title.
          </p>
        </div>
      ) : (
        visibleSections.map((section) => (
          <section key={section.key} className={ui.panel}>
            <h2 className={ui.panelTitle}>{section.label}</h2>
            <p className={ui.panelHint}>
              {section.rows.length}{" "}
              {section.rows.length === 1 ? "match" : "matches"}
            </p>
            <div>
              {section.rows.map((row) => (
                <div key={row.id} className={ui.listRow}>
                  <div className={ui.linkRow}>
                    <span className={section.badgeCls}>{section.label}</span>
                    <Link href={row.href} style={linkStyle}>
                      {row.primary}
                    </Link>
                  </div>
                  {row.secondary ? (
                    <span className={ui.cellMuted}>{row.secondary}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
