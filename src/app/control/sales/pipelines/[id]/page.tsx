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
      currency: currency || "EUR",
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
        <div className={styles.docWrap}>
          <Link href="/control/sales/pipelines" className={styles.docBack}>
            ← All pipelines
          </Link>
          <h1 className={styles.docTitle} style={{ marginTop: 14 }}>
            Pipeline not found
          </h1>
          <div className={styles.emptyPlain}>
            <p className={styles.emptyPlainText}>
              It may have been removed, or it belongs to a different
              workspace.
            </p>
            <Link href="/control/sales/pipelines" className={styles.btnPrimary}>
              Back to pipelines
            </Link>
          </div>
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
      <div className={styles.docWrapWide}>
      <Link href="/control/sales/pipelines" className={styles.docBack}>
        ← All pipelines
      </Link>
      <h1 className={styles.docTitle} style={{ marginTop: 14 }}>
        {pipeline.name}{" "}
        {pipeline.is_default && (
          <span className={`${styles.badge} ${styles.badgePurple}`}>Default</span>
        )}{" "}
        {isArchived && <span className={styles.badge}>Archived</span>}
      </h1>
      <p className={styles.docSubtitle}>
        {pipeline.description || "Shape the stages deals move through."}
      </p>
      <div className={styles.docActions}>
        <Link
          href={`/control/pipeline?pipeline=${pipeline.id}`}
          className={styles.btnPrimary}
        >
          Open board
        </Link>
      </div>

      {errorMessage && <div className={styles.error}>{errorMessage}</div>}

      <p className={styles.summaryLine}>
        <strong>{openCount}</strong> open deals (
        {formatMoney(openValue, currency)} in play) · <strong>{wonCount}</strong>{" "}
        won ({formatMoney(wonValue, currency)}) · <strong>{lostCount}</strong>{" "}
        lost ({formatMoney(lostValue, currency)}) ·{" "}
        <strong>{stages.length}</strong> stages · {deals.length} deal
        {deals.length === 1 ? "" : "s"} all-time
      </p>

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Pipeline details</h2>
          <p className={styles.docSectionHint}>Name and describe this pipeline.</p>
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
                <button type="submit" className={styles.btnQuiet}>
                  Set as default
                </button>
              </form>
            )}
            {isArchived ? (
              <form action={restorePipeline}>
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <button type="submit" className={styles.btnQuiet}>
                  Restore pipeline
                </button>
              </form>
            ) : (
              <form action={archivePipeline}>
                <input type="hidden" name="pipeline_id" value={pipeline.id} />
                <button type="submit" className={styles.btnQuiet}>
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

        <section className={styles.docSection}>
          <h2 className={styles.docSectionTitle}>Value by stage</h2>
          <p className={styles.docSectionHint}>
            Every deal in this pipeline, grouped by the stage it sits in.
          </p>
          {stages.length === 0 ? (
            <p className={styles.cellMuted}>No stages yet — add the first one below.</p>
          ) : (
            <div className={styles.dbWrap}>
            <table className={styles.dbTable}>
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
            </div>
          )}
        </section>

      <section className={styles.docSection}>
        <h2 className={styles.docSectionTitle}>Stages</h2>
        <p className={styles.docSectionHint}>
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
                    className={styles.btnQuiet}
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
                    className={styles.btnQuiet}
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
                    className={styles.btnQuietDanger}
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
      </div>
    </main>
  );
}
