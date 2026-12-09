import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  archivePipeline,
  createPipeline,
  restorePipeline,
  setDefaultPipeline,
} from "./actions";
import { GitBranch } from "lucide-react";
import styles from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type PipelineRow = {
  id: string;
  name: string;
  description: string | null;
  is_default: boolean;
  position: number;
  archived_at?: string | null;
};

type OpenDealRow = {
  pipeline_id: string;
  value: number | string | null;
  currency: string | null;
};

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A pipeline needs a name.",
  "duplicate-name": "A pipeline with that name already exists in this workspace.",
  "create-failed": "Something went wrong creating that pipeline. Please try again.",
  "update-failed": "Something went wrong saving that change. Please try again.",
  "pipeline-not-found": "That pipeline could not be found in this workspace.",
  "not-live":
    "Pipeline archiving is not live on Supabase yet. Run supabase/migrations/20261207002000_sales.sql in the Supabase SQL Editor, then try again.",
};

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "EUR",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("en-US")}`;
  }
}

export default async function SalesPipelinesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // select("*") so the page keeps working before the Sales migration
  // adds pipelines.archived_at — the field is simply absent (treated
  // as not archived) until then.
  const { data: pipelineData } = await supabase
    .from("pipelines")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const pipelines = (pipelineData ?? []) as PipelineRow[];
  const pipelineIds = pipelines.map((pipeline) => pipeline.id);

  const stageCounts = new Map<string, number>();
  const openDeals = new Map<string, { count: number; value: number; currency: string }>();

  if (pipelineIds.length > 0) {
    // Count stages per pipeline with the same single-pipeline eq()
    // lookup the pipeline detail page uses. The previous batched
    // .in("pipeline_id", …) row count could silently come back
    // empty and render "0 stages" for pipelines that have stages;
    // an exact head count per pipeline cannot drift that way.
    await Promise.all(
      pipelineIds.map(async (pipelineId) => {
        const { count } = await supabase
          .from("pipeline_stages")
          .select("id", { count: "exact", head: true })
          .eq("workspace_id", workspaceId)
          .eq("pipeline_id", pipelineId);
        stageCounts.set(pipelineId, count ?? 0);
      }),
    );

    const { data: dealData } = await supabase
      .from("deals")
      .select("pipeline_id, value, currency")
      .eq("workspace_id", workspaceId)
      .in("pipeline_id", pipelineIds)
      .eq("status", "open");

    // Sum per pipeline; the displayed currency is the one used by
    // the largest share of that pipeline's open value.
    const byCurrency = new Map<string, Map<string, number>>();
    for (const deal of (dealData ?? []) as OpenDealRow[]) {
      const value = Number(deal.value ?? 0);
      const entry = openDeals.get(deal.pipeline_id) ?? {
        count: 0,
        value: 0,
        currency: "EUR",
      };
      entry.count += 1;
      entry.value += value;
      openDeals.set(deal.pipeline_id, entry);

      const currency = deal.currency ?? "BDT";
      const perPipeline = byCurrency.get(deal.pipeline_id) ?? new Map();
      perPipeline.set(currency, (perPipeline.get(currency) ?? 0) + value);
      byCurrency.set(deal.pipeline_id, perPipeline);
    }
    for (const [pipelineId, perPipeline] of byCurrency) {
      const entry = openDeals.get(pipelineId);
      if (!entry) continue;
      let best = entry.currency;
      let bestValue = -1;
      for (const [currency, value] of perPipeline) {
        if (value > bestValue) {
          bestValue = value;
          best = currency;
        }
      }
      entry.currency = best;
    }
  }

  const active = pipelines.filter((pipeline) => !pipeline.archived_at);
  const archived = pipelines.filter((pipeline) => pipeline.archived_at);

  const errorMessage = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES["update-failed"])
    : null;

  function pipelinePanel(pipeline: PipelineRow) {
    const stages = stageCounts.get(pipeline.id) ?? 0;
    const open = openDeals.get(pipeline.id) ?? { count: 0, value: 0, currency: "EUR" };
    const isArchived = Boolean(pipeline.archived_at);

    return (
      <section key={pipeline.id} className={styles.plainSection}>
        <div className={styles.listRow} style={{ paddingTop: 0 }}>
          <div>
            <h2 className={styles.plainSectionTitle}>
              {pipeline.name}{" "}
              {pipeline.is_default && (
                <span className={`${styles.badge} ${styles.badgePurple}`}>Default</span>
              )}{" "}
              {isArchived && <span className={styles.badge}>Archived</span>}
            </h2>
            <p className={styles.panelHint} style={{ margin: 0 }}>
              {pipeline.description || "No description."}
            </p>
          </div>
          <p className={styles.cellMuted} style={{ textAlign: "right" }}>
            {stages} stage{stages === 1 ? "" : "s"} · {open.count} open deal
            {open.count === 1 ? "" : "s"}
            <br />
            <span className={styles.cellStrong} style={{ fontSize: 14 }}>
              {formatMoney(open.value, open.currency)}
            </span>{" "}
            open value
          </p>
        </div>
        <div className={styles.toolbar} style={{ marginTop: 14 }}>
          <Link
            href={`/control/sales/pipelines/${pipeline.id}`}
            className={`${styles.btnPrimary} ${styles.btnSmall}`}
          >
            Manage stages
          </Link>
          <Link
            href={`/control/pipeline?pipeline=${pipeline.id}`}
            className={styles.btnQuiet}
          >
            Open board
          </Link>
          {!pipeline.is_default && !isArchived && (
            <form action={setDefaultPipeline}>
              <input type="hidden" name="pipeline_id" value={pipeline.id} />
              <button type="submit" className={styles.btnQuiet}>
                Set as default
              </button>
            </form>
          )}
          {isArchived ? (
            <form action={restorePipeline}>
              <input type="hidden" name="pipeline_id" value={pipeline.id} />
              <button type="submit" className={styles.btnQuiet}>
                Restore
              </button>
            </form>
          ) : (
            <form action={archivePipeline}>
              <input type="hidden" name="pipeline_id" value={pipeline.id} />
              <button type="submit" className={styles.btnQuiet}>
                Archive
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <GitBranch size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>Pipelines</h1>
        </div>
        <a href="#create-pipeline" className={styles.btnPrimary}>
          Create pipeline
        </a>
      </div>

      {errorMessage && <div className={styles.error}>{errorMessage}</div>}

      <section
        className={styles.plainSection}
        id="create-pipeline"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={styles.plainSectionTitle}>Create a pipeline</h2>
        <p className={styles.panelHint}>
          Starts with the standard six stages — New Lead, Qualified, Proposal,
          Negotiation, Won, Lost — ready to use or reshape.
        </p>
        <form action={createPipeline} className={styles.form}>
          <div className={styles.formRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pipeline-name">
                Name
              </label>
              <input
                id="pipeline-name"
                name="name"
                className={styles.input}
                placeholder="e.g. Enterprise Sales"
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pipeline-description">
                Description
              </label>
              <input
                id="pipeline-description"
                name="description"
                className={styles.input}
                placeholder="What kind of deals move through this pipeline?"
              />
            </div>
          </div>
          <div>
            <button type="submit" className={styles.btnPrimary}>
              Create pipeline
            </button>
          </div>
        </form>
      </section>

      {pipelines.length === 0 ? (
        <div className={styles.emptyPlain}>
          <p className={styles.emptyPlainTitle}>No pipelines yet</p>
          <p className={styles.emptyPlainText}>
            Create your first pipeline above — it arrives with the standard six
            stages, ready for deals.
          </p>
        </div>
      ) : (
        <>
          {active.map(pipelinePanel)}
          {archived.length > 0 && (
            <>
              <h2 className={styles.plainSectionTitle} style={{ marginTop: 6 }}>
                Archived
              </h2>
              {archived.map(pipelinePanel)}
            </>
          )}
        </>
      )}
    </main>
  );
}
