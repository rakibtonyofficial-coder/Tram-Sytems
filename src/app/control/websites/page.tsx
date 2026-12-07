import Link from "next/link";
import {
  BookOpen,
  ClipboardList,
  Filter,
  Globe,
  HelpCircle,
  LayoutTemplate,
  Lock,
  MessageCircle,
  Presentation,
} from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TEMPLATES } from "@/lib/control/page-templates";
import SoonBadge from "../ui/soon-badge";
import HubRecentPages, { type HubRecentPage } from "./hub-recent-pages";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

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
    icon: ClipboardList,
    name: "Surveys",
    blurb:
      "Multi-step surveys that qualify visitors before they ever reach a form.",
  },
  {
    icon: HelpCircle,
    name: "Quizzes",
    blurb:
      "Scored quizzes that segment leads by their answers, GHL-style.",
  },
  {
    icon: MessageCircle,
    name: "Chat Widget",
    blurb:
      "A live-chat bubble on every page that drops conversations into your inbox.",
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

type SiteLite = {
  id: string;
  name: string;
  slug: string;
  is_published: boolean;
  updated_at: string;
};

/**
 * Websites hub — the GoHighLevel-style Sites dashboard: a stats
 * row (sites, pages, funnels, total views), quick-create actions,
 * a recent-pages table with instant publish toggles, and the module
 * cards. Every number comes from ONE parallel wave of narrowed
 * queries; not-yet-built pieces are honest SOON cards, not links.
 */
export default async function WebsitesHubPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const [sitesResult, pagesCountResult, funnelsCountResult, viewsCountResult, recentResult] =
    await Promise.all([
      supabase
        .from("sites")
        .select("id, name, slug, is_published, updated_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
        .limit(100),
      supabase
        .from("site_pages")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("funnels")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("page_views")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId),
      supabase
        .from("site_pages")
        .select("id, site_id, title, slug, is_published, updated_at")
        .eq("workspace_id", workspaceId)
        .order("updated_at", { ascending: false })
        .limit(8),
    ]);

  const sites = (sitesResult.data ?? []) as SiteLite[];
  const siteById = new Map(sites.map((site) => [site.id, site]));
  const pageCount = pagesCountResult.count ?? 0;
  const funnelCount = funnelsCountResult.count ?? 0;
  const totalViews = viewsCountResult.count ?? 0;

  const recentPages: HubRecentPage[] = (recentResult.data ?? []).map(
    (page) => ({
      id: page.id as string,
      title: page.title as string,
      slug: page.slug as string,
      is_published: Boolean(page.is_published),
      updated_at: page.updated_at as string,
      siteName: siteById.get(page.site_id as string)?.name ?? "—",
      sitePublished:
        siteById.get(page.site_id as string)?.is_published ?? false,
    })
  );

  const stats = [
    { label: "Sites", value: sites.length, hint: "Brands with pages under them" },
    { label: "Pages", value: pageCount, hint: "Across every site" },
    { label: "Funnels", value: funnelCount, hint: "Multi-step journeys" },
    {
      label: "Total page views",
      value: totalViews,
      hint: "Public page and funnel visits",
    },
  ];

  const liveCards = [
    {
      icon: Globe,
      name: "Websites",
      blurb:
        "Your sites and pages. Build visually in the builder, publish on your app link, and capture leads straight into the CRM.",
      meta: `${sites.length} site${sites.length === 1 ? "" : "s"} · ${pageCount} page${pageCount === 1 ? "" : "s"}`,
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
      meta: "Standalone + embeddable",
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
          <Link href="/control/pages#create-site" className={ui.btnGhost}>
            + New Website
          </Link>
          <Link href="/control/funnels#create-funnel" className={ui.btnGhost}>
            + New Funnel
          </Link>
          <Link href="/control/pages/templates" className={ui.btnPrimary}>
            Browse Templates
          </Link>
        </div>
      </header>

      <div className={ui.stats}>
        {stats.map((stat) => (
          <div key={stat.label} className={`${ui.stat} ${w.elevate}`}>
            <span className={ui.statLabel}>{stat.label}</span>
            <span className={ui.statValue}>{stat.value}</span>
            <span className={ui.statHint}>{stat.hint}</span>
          </div>
        ))}
      </div>

      <section
        className={`${ui.panel} ${w.elevate}`}
        style={{ marginTop: 18 }}
      >
        <h2 className={ui.panelTitle}>Recent pages</h2>
        <p className={ui.panelHint}>
          The pages you touched last — jump back into the builder, view the
          live page, or publish and unpublish without leaving this screen.
        </p>
        <HubRecentPages initialPages={recentPages} />
      </section>

      <div className={ui.grid3} style={{ marginTop: 18 }}>
        {liveCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.name}
              href={card.href}
              className={`${w.card} ${w.cardHover}`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 9,
                padding: 20,
                textDecoration: "none",
                borderRadius: 18,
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
                  background: "var(--tc-red-tint)",
                  color: "var(--tc-red)",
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
                <span style={{ color: "var(--tc-red)", fontWeight: 700, fontSize: 13 }}>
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
              className={w.card}
              aria-disabled="true"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 9,
                padding: 20,
                opacity: 0.75,
                borderRadius: 18,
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
                  background: "var(--tc-surface-muted)",
                  color: "var(--tc-muted)",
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

      <section
        className={`${ui.panel} ${w.elevate}`}
        style={{ marginTop: 18 }}
      >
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
