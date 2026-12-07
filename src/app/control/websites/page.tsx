import Link from "next/link";
import {
  BookOpen,
  ClipboardList,
  Filter,
  Globe,
  LayoutTemplate,
  Lock,
  Presentation,
} from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import SoonBadge from "../ui/soon-badge";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const SOON_CARDS = [
  {
    icon: BookOpen,
    name: "Blogs",
    blurb:
      "Publish articles on your site to bring in search traffic and feed your funnels.",
  },
  {
    icon: Presentation,
    name: "Webinars",
    blurb:
      "Registration pages and automated webinar funnels for launches and trainings.",
  },
  {
    icon: Lock,
    name: "Memberships",
    blurb:
      "Gated content areas for courses and communities, with member-only pages.",
  },
  {
    icon: Globe,
    name: "Custom domains",
    blurb:
      "Serve your sites from your own domain (yourbrand.com) instead of /p/<slug> on this app.",
  },
];

/**
 * Websites hub — the GoHighLevel-style Sites landing: big visual
 * cards into the working builders (websites, funnels, templates,
 * forms), with the not-yet-built pieces shown as honest SOON cards
 * that are not links and do nothing when clicked.
 */
export default async function WebsitesHubPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [sitesResult, pagesResult, funnelsResult] = await Promise.all([
    supabase
      .from("sites")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("site_pages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("funnels")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
  ]);

  const siteCount = sitesResult.count ?? 0;
  const pageCount = pagesResult.count ?? 0;
  const funnelCount = funnelsResult.count ?? 0;

  const liveCards = [
    {
      icon: Globe,
      name: "Websites",
      blurb:
        "Your sites and pages. Build visually in the builder, publish on your app link, and capture leads straight into the CRM.",
      meta: `${siteCount} site${siteCount === 1 ? "" : "s"} · ${pageCount} page${pageCount === 1 ? "" : "s"}`,
      href: "/control/pages",
      cta: "Open websites",
    },
    {
      icon: Filter,
      name: "Funnels",
      blurb:
        "Step-by-step funnels for offers and launches — opt-in, sales and booking steps on one public link.",
      meta: `${funnelCount} funnel${funnelCount === 1 ? "" : "s"}`,
      href: "/control/funnels",
      cta: "Open funnels",
    },
    {
      icon: LayoutTemplate,
      name: "Templates",
      blurb:
        "Start from a proven layout. Every template has a live preview — see the whole page before you commit to it.",
      meta: `${PAGE_TEMPLATES.length} templates`,
      href: "/control/pages/templates",
      cta: "Browse templates",
    },
    {
      icon: ClipboardList,
      name: "Forms",
      blurb:
        "Standalone forms you can embed in any page — or skip them and use a page's built-in lead form instead.",
      meta: "Marketing → Forms",
      href: "/control/forms",
      cta: "Open forms",
    },
  ];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>
            Websites &amp; <em>Funnels</em>
          </h1>
          <p className={ui.subtitle}>
            {`Build pages that capture leads for ${context.workspace.name} — pick a builder below, or start from a template with a live preview.`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/pages/templates" className={ui.btnPrimary}>
            Start from a template
          </Link>
        </div>
      </header>

      <div className={ui.grid3}>
        {liveCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.name}
              href={card.href}
              className={ui.card}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 9,
                padding: 20,
                textDecoration: "none",
              }}
            >
              <span
                aria-hidden
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: "rgba(239, 68, 68, 0.14)",
                  color: "#f87171",
                }}
              >
                <Icon size={22} />
              </span>
              <p className={ui.cardTitle} style={{ margin: 0, fontSize: 17 }}>
                {card.name}
              </p>
              <p className={ui.cardMeta} style={{ margin: 0, lineHeight: 1.55 }}>
                {card.blurb}
              </p>
              <span
                className={ui.linkRow}
                style={{ marginTop: "auto", justifyContent: "space-between" }}
              >
                <span className={ui.cellMuted}>{card.meta}</span>
                <span style={{ color: "#f87171", fontWeight: 700, fontSize: 13 }}>
                  {card.cta} →
                </span>
              </span>
            </Link>
          );
        })}

        {SOON_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.name}
              className={ui.card}
              aria-disabled="true"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 9,
                padding: 20,
                opacity: 0.75,
              }}
            >
              <span
                aria-hidden
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: "rgba(255, 255, 255, 0.06)",
                  color: "var(--tc-muted, #a7a3b8)",
                }}
              >
                <Icon size={22} />
              </span>
              <p
                className={ui.cardTitle}
                style={{
                  margin: 0,
                  fontSize: 17,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {card.name}
                <SoonBadge />
              </p>
              <p className={ui.cardMeta} style={{ margin: 0, lineHeight: 1.55 }}>
                {card.blurb}
              </p>
              <span className={ui.cellMuted} style={{ marginTop: "auto" }}>
                On the roadmap — not live yet.
              </span>
            </div>
          );
        })}
      </div>

      <section className={ui.panel} style={{ marginTop: 18 }}>
        <h2 className={ui.panelTitle}>How it works</h2>
        <p className={ui.panelHint} style={{ lineHeight: 1.65 }}>
          1. Create a site, then add pages by hand or from a template. 2. Edit
          in the builder — reorder sections from the list and watch the live
          preview. 3. Publish the page <em>and</em> its site, and the page is
          live at <span className={ui.mono}>/p/&lt;slug&gt;</span> on this app.
          A lead form or booking form on the page drops every submission
          straight into CRM → Leads, with a follow-up for bookings — no
          integrations to wire up.
        </p>
      </section>
    </main>
  );
}
