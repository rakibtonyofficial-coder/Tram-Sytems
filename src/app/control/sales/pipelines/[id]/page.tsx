import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  addStage,
  archivePipeline,
  deleteStage,
  moveStage,
  restorePipeline,
  setDefaultPipeline,
  updatePipeline,
  updateStage,
} from "../actions";
import styles from "../../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

type PipelineRow = {
  id: string;
  name: string;
  description: string | null;
  is_default: boolean;
  archived_at?: string | null;
};

type StageRow = {
  id: string;
  name: string;
  position: number;
  probability: number;
  color?: string | null;
};

type DealRow = {
  stage_id: string;
  value: number | string | null;
  currency: string | null;
  status: string;
};

const STAGE_COLORS = ["purple", "green", "amber", "red", "neutral"] as const;

const COLOR_BADGE: Record<string, string> = {
  purple: styles.badgePurple,
  green: styles.badgeGreen,
  amber: styles.badgeAmber,
  red: styles.badgeRed,
  neutral: "",
};

const ERROR_MESSAGES: Record<string, string> = {
  "missing-name": "A pipeline needs a name.",
  "duplicate-name": "A pipeline with that name already exists in this workspace.",
  "missing-stage-name": "A stage needs a name.",
  "duplicate-stage": "A stage with that name already exists in this pipeline.",
  "create-failed": "Something went wrong creating that stage. Please try again.",
  "update-failed": "Something went wrong saving that change. Please try again.",
  "stage-has-deals":
    "That stage still holds deals, so it cannot be deleted. Move its deals to another stage first.",
  "last-stage": "A pipeline must keep at least one stage, so the last stage cannot be deleted.",
};

function formatMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString("en-US")}`;
  }
}

function stageColor(stage: StageRow): string {
  return stage.color && (STAGE_COLORS as readonly string[]).includes(stage.color)
    ? stage.color
    : "purple";
}

export default async function SalesPipelineDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: pipelineData } = await supabase
    .from("pipelines")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();

  const pipeline = pipelineData as PipelineRow | null;

  if (!pipeline) {
    return (
      <main className={styles.page}>
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>Brand You Brain / Sales</p>
            <h1 className={styles.title}>
              Pipeline <em>not found</em>
            </h1>
          </div>
        </div>
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>This pipeline does not exist here</p>
          <p className={styles.emptyText}>
            It may have been removed, or it belongs to a different workspace.
          </p>
          <Link href="/control/sales/pipelines" className={styles.btnPrimary}>
            Back to pipelines
          </Link>
        </div>
      </main>
    );
  }

  const { data: stageData } = await supabase
    .from("pipeline_stages")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipeline.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const stages = (stageData ?? []) as StageRow[];

  const { data: dealData } = await supabase
    .from("deals")
    .select("stage_id, value, currency, status")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipeline.id);

  const deals = (dealData ?? []) as DealRow[];

  // One display currency per pipeline (the board does the same):
  // the currency carrying the largest share of total deal value.
  const valueByCurrency = new Map<string, number>();
  for (const deal of deals) {
    const currency = deal.currency ?? "BDT";
    valueByCurrency.set(
      currency,
      (valueByCurrency.get(currency) ?? 0) + Number(deal.value ?? 0),
    );
  }
  let currency = "BDT";
  let bestValue = -1;
  for (const [code, value] of valueByCurrency) {
    if (value > bestValue) {
      bestValue = value;
      currency = code;
    }
  }

  const byStage = new Map<string, { count: number; value: number }>();
  let openCount = 0;
  let openValue = 0;
  let wonCount = 0;
  let wonValue = 0;
  let lostCount = 0;
  let lostValue = 0;

  for (const deal of deals) {
    const value = Number(deal.value ?? 0);
    const entry = byStage.get(deal.stage_id) ?? { count: 0, value: 0 };
    entry.count += 1;
    entry.value += value;
    byStage.set(deal.stage_id, entry);

    if (deal.status === "won") {
      wonCount += 1;
      wonValue += value;
    } else if (deal.status === "lost") {
      lostCount += 1;
      lostValue += value;
    } else {
      openCount += 1;
      openValue += value;
    }
  }

  const isArchived = Boolean(pipeline.archived_at);
  const errorMessage = query.error
    ? (ERROR_MESSAGES[query.error] ?? ERROR_MESSAGES["update-failed"])
    : null;

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Brand You Brain / Sales / Pipelines</p>
          <h1 className={styles.title}>
            {pipeline.name}{" "}
            {pipeline.is_default && (
              <span className={`${styles.badge} ${styles.badgePurple}`}>Default</span>
            )}{" "}
            {isArchived && <span className={styles.badge}>Archived</span>}
          </h1>
          <p className={styles.subtitle}>
            {pipeline.description || "Shape the stages deals move through."}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/control/sales/pipelines" className={styles.btnGhost}>
            ← All pipelines
          </Link>
          <Link href="/control/pipeline" className={styles.btnPrimary}>
            Open board
          </Link>
        </div>
      </div>

      {errorMessage && <div className={styles.error}>{errorMessage}</div>}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Open deals</p>
          <p className={styles.statValue}>{openCount}</p>
          <p className={styles.statHint}>
            {formatMoney(openValue, currency)} in play
          </p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Won</p>
          <p className={styles.statValue}>{wonCount}</p>
          <p className={styles.statHint}>
            {formatMoney(wonValue, currency)} closed won
          </p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Lost</p>
          <p className={styles.statValue}>{lostCount}</p>
          <p className={styles.statHint}>
            {formatMoney(lostValue, currency)} closed lost
          </p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Stages</p>
          <p className={styles.statValue}>{stages.length}</p>
          <p className={styles.statHint}>
            {deals.length} deal{deals.length === 1 ? "" : "s"} all-time in this
            pipeline
          </p>
        </div>
      </div>

      <div className={styles.grid2}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Pipeline details</h2>
          <p className={styles.panelHint}>Name and describe this pipeline.</p>
          <form action={updatePipeline} className={styles.form}>
            <input type="hidden" name="pipeline_id" value={pipeline.id} />
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pipeline-name">
                Name
              </label>
              <input
                id="pipeline-name"
                name="name"
                className={styles.input}
                defaultValue={pipeline.name}
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="pipeline-description">
                Description
              </label>
              <textarea
                id="pipeline-description"
                name="description"
                className={styles.textarea}
                defaultValue={pipeline.description ?? ""}
                placeholder="What kind of deals move through this pipeline?"
              />
            </div>
            <div>
              <button type="submit" className={styles.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>
          <hr className={styles.divider} />
          <div className={styles.toolbar}>
            {!pipeline.is_default && !isArchived && (
              <form action={setDefaultPipeline}>
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <input type="hidden" name="back" value="detail" />
                <button type="submit" className={`${styles.btnGhost} ${styles.btnSmall}`}>
                  Set as default
                </button>
              </form>
            )}
            {isArchived ? (
              <form action={restorePipeline}>
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <button type="submit" className={`${styles.btnGhost} ${styles.btnSmall}`}>
                  Restore pipeline
                </button>
              </form>
            ) : (
              <form action={archivePipeline}>
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <button type="submit" className={`${styles.btnGhost} ${styles.btnSmall}`}>
                  Archive pipeline
                </button>
              </form>
            )}
          </div>
          <p className={styles.panelHint} style={{ margin: "12px 0 0" }}>
            Archiving hides a pipeline from everyday use without deleting its
            stages or deals. It can be restored at any time.
          </p>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Value by stage</h2>
          <p className={styles.panelHint}>
            Every deal in this pipeline, grouped by the stage it sits in.
          </p>
          {stages.length === 0 ? (
            <p className={styles.cellMuted}>No stages yet — add the first one below.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Deals</th>
                  <th>Value</th>
                  <th>Prob.</th>
                </tr>
              </thead>
              <tbody>
                {stages.map((stage) => {
                  const entry = byStage.get(stage.id) ?? { count: 0, value: 0 };
                  return (
                    <tr key={stage.id}>
                      <td>
                        <span
                          className={`${styles.badge} ${COLOR_BADGE[stageColor(stage)]}`}
                        >
                          {stage.name}
                        </span>
                      </td>
                      <td>{entry.count}</td>
                      <td>{formatMoney(entry.value, currency)}</td>
                      <td className={styles.cellMuted}>{stage.probability}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Stages</h2>
        <p className={styles.panelHint}>
          Rename a stage, tune its win probability and colour, or reorder the
          flow. A stage holding deals cannot be deleted, and a pipeline always
          keeps at least one stage. Renaming the Won or Lost stage changes how
          the board marks deals closed — the board keys off those exact names.
        </p>

        {stages.length === 0 ? (
          <p className={styles.cellMuted}>No stages yet.</p>
        ) : (
          stages.map((stage, index) => {
            const entry = byStage.get(stage.id) ?? { count: 0, value: 0 };
            const color = stageColor(stage);
            return (
              <form
                key={stage.id}
                action={updateStage}
                className={styles.listRow}
                style={{ gap: 10, flexWrap: "wrap" }}
              >
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <input type="hidden" name="stage_id" value={stage.id} />
                <span
                  className={`${styles.badge} ${COLOR_BADGE[color]}`}
                  title={`Stage colour: ${color}`}
                >
                  {index + 1}
                </span>
                <input
                  name="name"
                  className={styles.input}
                  style={{ flex: "2 1 160px", width: "auto" }}
                  defaultValue={stage.name}
                  aria-label="Stage name"
                  required
                />
                <input
                  name="probability"
                  type="number"
                  min={0}
                  max={100}
                  className={styles.input}
                  style={{ flex: "0 1 90px", width: "auto" }}
                  defaultValue={stage.probability}
                  aria-label="Win probability percent"
                />
                <select
                  name="color"
                  className={styles.select}
                  style={{ flex: "0 1 130px", width: "auto" }}
                  defaultValue={color}
                  aria-label="Stage colour"
                >
                  {STAGE_COLORS.map((option) => (
                    <option key={option} value={option}>
                      {option[0].toUpperCase() + option.slice(1)}
                    </option>
                  ))}
                </select>
                <span className={styles.cellMuted} style={{ minWidth: 110 }}>
                  {entry.count} deal{entry.count === 1 ? "" : "s"} ·{" "}
                  {formatMoney(entry.value, currency)}
                </span>
                <span className={styles.toolbar}>
                  <button
                    type="submit"
                    formAction={moveStage}
                    name="direction"
                    value="up"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                    disabled={index === 0}
                    title="Move stage up"
                  >
                    ↑
                  </button>
                  <button
                    type="submit"
                    formAction={moveStage}
                    name="direction"
                    value="down"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                    disabled={index === stages.length - 1}
                    title="Move stage down"
                  >
                    ↓
                  </button>
                  <button type="submit" className={`${styles.btnPrimary} ${styles.btnSmall}`}>
                    Save
                  </button>
                  <button
                    type="submit"
                    formAction={deleteStage}
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                    title="Delete stage"
                  >
                    Delete
                  </button>
                </span>
              </form>
            );
          })
        )}

        <hr className={styles.divider} />
        <form action={addStage} className={styles.toolbar}>
          <input type="hidden" name="pipeline_id" value={pipeline.id} />
          <input
            name="name"
            className={styles.input}
            style={{ flex: "2 1 160px", width: "auto" }}
            placeholder="New stage name"
            aria-label="New stage name"
            required
          />
          <input
            name="probability"
            type="number"
            min={0}
            max={100}
            className={styles.input}
            style={{ flex: "0 1 90px", width: "auto" }}
            placeholder="%"
            aria-label="Win probability percent"
          />
          <select
            name="color"
            className={styles.select}
            style={{ flex: "0 1 130px", width: "auto" }}
            defaultValue="purple"
            aria-label="Stage colour"
          >
            {STAGE_COLORS.map((option) => (
              <option key={option} value={option}>
                {option[0].toUpperCase() + option.slice(1)}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.btnPrimary}>
            Add stage
          </button>
        </form>
      </section>
    </main>
  );
}
