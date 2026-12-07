import { ArrowUpRight, Filter, Plus, Workflow } from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { loadWebsiteCounts } from "@/lib/control/websites";
import { createFunnel } from "./actions";
import FunnelList, { type FunnelListItem } from "./funnel-list";
import SubmitButton from "../ui/submit-button";
import ui from "../ui/ui.module.css";
import w from "../ui/websites-ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken": "That URL is already in use. Choose a different funnel name or slug.",
  "missing-name": "Please enter a name for your funnel.",
  "create-failed": "The funnel could not be created. Please try again.",
};

export default async function FunnelsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [context, params] = await Promise.all([getWorkspaceContext(), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("funnels")
    .select("id, name, slug, is_published, created_at")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const rawFunnels = data ?? [];
  const counts = await loadWebsiteCounts(supabase, context.workspace.id, {
    funnelIds: rawFunnels.map((funnel) => funnel.id as string),
  });
  const funnels: FunnelListItem[] = rawFunnels.map((funnel) => ({
    id: funnel.id as string,
    name: funnel.name as string,
    slug: funnel.slug as string,
    is_published: Boolean(funnel.is_published),
    created_at: funnel.created_at as string,
    stepCount: counts.funnelSteps.get(funnel.id as string) ?? 0,
  }));
  const publishedCount = funnels.filter((funnel) => funnel.is_published).length;
  const stepCount = funnels.reduce((sum, funnel) => sum + funnel.stepCount, 0);

  const stats = [
    { label: "Funnels", value: funnels.length, hint: "Built in this workspace", icon: Workflow },
    { label: "Published", value: publishedCount, hint: "Live public journeys", icon: ArrowUpRight },
    { label: "Steps", value: stepCount, hint: "Across your funnels", icon: Filter },
  ];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>Funnels that <em>flow</em></h1>
          <p className={ui.subtitle}>
            Build connected landing, offer, and follow-up pages for {context.workspace.name}.
          </p>
        </div>
        <div className={ui.headerActions}>
          <a href="#create-funnel" className={ui.btnPrimary}><Plus size={16} /> New funnel</a>
        </div>
      </header>

      {error && <div className={ui.notice}>The funnels tables are not available yet. Apply the Websites and Funnels Supabase migration, then reload this page.</div>}
      {params.error && <div className={ui.error}>{ERROR_MESSAGES[params.error] ?? "Something went wrong. Please try again."}</div>}

      <div className={ui.stats}>
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article key={stat.label} className={`${ui.stat} ${w.elevate}`}>
              <div className={w.statTop}><span className={ui.statLabel}>{stat.label}</span><Icon size={17} aria-hidden /></div>
              <span className={ui.statValue}>{stat.value}</span>
              <span className={ui.statHint}>{stat.hint}</span>
            </article>
          );
        })}
      </div>

      <FunnelList funnels={funnels} />

      <section id="create-funnel" className={`${ui.panel} ${w.createPanel}`}>
        <div className={w.createHeading}>
          <div className={w.createIcon}><Workflow size={19} /></div>
          <div>
            <h2 className={ui.panelTitle}>Create a funnel</h2>
            <p className={ui.panelHint}>Start with two ready-to-edit steps: a landing page and a thank-you page.</p>
          </div>
        </div>
        <form action={createFunnel} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Funnel name *</span>
              <input className={ui.input} name="name" placeholder="e.g. Website redesign offer" required />
            </label>
            <label className={`${ui.field} ${ui.grow}`}>
              <span className={ui.label}>URL slug (optional)</span>
              <input className={ui.input} name="slug" placeholder="Auto-generated from name" />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Accent colour</span>
              <input className={ui.input} name="primary_color" placeholder="#C93435" />
            </label>
            <div className={w.createSubmit}><SubmitButton label="Create funnel" pendingLabel="Creating…" /></div>
          </div>
        </form>
      </section>
    </main>
  );
}
