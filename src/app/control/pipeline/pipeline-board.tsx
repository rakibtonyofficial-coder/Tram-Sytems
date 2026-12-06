"use client";

import Link from "next/link";
import { useState, type DragEvent } from "react";
import { createDeal, moveDeal } from "./actions";
import styles from "../ui/ui.module.css";

export type PipelineStage = {
  id: string;
  name: string;
  position: number;
  probability: number;
};

export type PipelineDeal = {
  id: string;
  stageId: string;
  title: string;
  value: number;
  currency: string;
  status: string;
  expectedCloseDate: string | null;
  contactName: string | null;
  companyName: string | null;
};

export type PipelineContactOption = {
  id: string;
  name: string;
};

export type PipelineBoardProps = {
  pipelineName: string;
  workspaceName: string;
  stages: PipelineStage[];
  deals: PipelineDeal[];
  contacts: PipelineContactOption[];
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

function formatCloseDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

export default function PipelineBoard({
  pipelineName,
  workspaceName,
  stages,
  deals,
  contacts,
}: PipelineBoardProps) {
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  const dealsByStage = new Map<string, PipelineDeal[]>();
  for (const stage of stages) {
    dealsByStage.set(stage.id, []);
  }
  for (const deal of deals) {
    dealsByStage.get(deal.stageId)?.push(deal);
  }

  // The board's primary currency is taken from the first deal, for
  // formatting stage totals (deals in one pipeline share a currency
  // in practice; each card still shows its own currency).
  const boardCurrency = deals[0]?.currency ?? "BDT";
  const boardTotal = deals.reduce((sum, deal) => sum + deal.value, 0);

  const probabilityByStage = new Map(
    stages.map((stage) => [stage.id, stage.probability])
  );
  const weightedTotal = deals.reduce(
    (sum, deal) =>
      sum + (deal.value * (probabilityByStage.get(deal.stageId) ?? 0)) / 100,
    0
  );

  function handleDragStart(event: DragEvent<HTMLElement>, dealId: string) {
    event.dataTransfer.setData("text/plain", dealId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(event: DragEvent<HTMLElement>, stageId: string) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverStageId(stageId);
  }

  function handleDrop(event: DragEvent<HTMLElement>, stageId: string) {
    event.preventDefault();
    setDragOverStageId(null);

    const dealId = event.dataTransfer.getData("text/plain");
    if (!dealId) {
      return;
    }

    const deal = deals.find((item) => item.id === dealId);
    if (!deal || deal.stageId === stageId) {
      return;
    }

    const formData = new FormData();
    formData.set("deal_id", dealId);
    formData.set("stage_id", stageId);
    void moveDeal(formData);
  }

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>Tram Control / Sales Pipeline</p>
          <h1 className={styles.title}>{pipelineName}</h1>
          <p className={styles.subtitle}>
            {workspaceName} — drag deals between stages to keep the pipeline
            honest.
          </p>
        </div>
      </div>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Open deals</p>
          <p className={styles.statValue}>{deals.length}</p>
          <p className={styles.statHint}>across {stages.length} stages</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Pipeline value</p>
          <p className={styles.statValue}>
            {formatMoney(boardTotal, boardCurrency)}
          </p>
          <p className={styles.statHint}>total open value</p>
        </div>
        <div className={styles.stat}>
          <p className={styles.statLabel}>Weighted value</p>
          <p className={styles.statValue}>
            {formatMoney(weightedTotal, boardCurrency)}
          </p>
          <p className={styles.statHint}>adjusted by stage probability</p>
        </div>
      </div>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Add a deal</h2>
        <p className={styles.panelHint}>
          New deals land on the board in the stage you pick.
        </p>
        <form action={createDeal} className={styles.toolbar}>
          <input
            name="title"
            placeholder="Deal title"
            required
            className={`${styles.input} ${styles.grow}`}
            aria-label="Deal title"
          />
          <input
            name="value"
            type="number"
            min="0"
            step="0.01"
            placeholder="Value"
            className={styles.input}
            style={{ width: 130 }}
            aria-label="Deal value"
          />
          <select
            name="stage_id"
            required
            defaultValue={stages[0]?.id ?? ""}
            className={styles.select}
            aria-label="Stage"
          >
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
          <select
            name="contact_id"
            defaultValue=""
            className={styles.select}
            aria-label="Contact (optional)"
          >
            <option value="">No contact</option>
            {contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className={`${styles.btnPrimary} ${styles.btnSmall}`}
          >
            Add deal
          </button>
        </form>
      </section>

      <div className={styles.board}>
        {stages.map((stage) => {
          const stageDeals = dealsByStage.get(stage.id) ?? [];
          const stageTotal = stageDeals.reduce(
            (sum, deal) => sum + deal.value,
            0,
          );
          const weightedStageTotal = stageDeals.reduce(
            (sum, deal) => sum + (deal.value * stage.probability) / 100,
            0,
          );
          const isDragOver = dragOverStageId === stage.id;

          return (
            <section
              key={stage.id}
              className={styles.column}
              style={
                isDragOver
                  ? {
                      borderColor: "rgba(168, 121, 255, 0.65)",
                      background: "rgba(139, 92, 246, 0.08)",
                    }
                  : undefined
              }
              onDragOver={(event) => handleDragOver(event, stage.id)}
              onDragLeave={() => setDragOverStageId(null)}
              onDrop={(event) => handleDrop(event, stage.id)}
            >
              <header className={styles.columnHead}>
                <h2 className={styles.columnTitle}>{stage.name}</h2>
                <span className={styles.columnMeta}>
                  {stageDeals.length}{" "}
                  {stageDeals.length === 1 ? "deal" : "deals"}
                </span>
              </header>

              <div>
                <div
                  className={styles.progressTrack}
                  role="img"
                  aria-label={`Stage probability ${stage.probability}%`}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${stage.probability}%` }}
                  />
                </div>
                <p className={styles.cardMeta} style={{ marginTop: 8 }}>
                  {formatMoney(stageTotal, boardCurrency)} total ·{" "}
                  {formatMoney(weightedStageTotal, boardCurrency)} weighted (
                  {stage.probability}%)
                </p>
              </div>

              {stageDeals.map((deal) => (
                <article
                  key={deal.id}
                  className={styles.card}
                  draggable
                  onDragStart={(event) => handleDragStart(event, deal.id)}
                >
                  <h3 className={styles.cardTitle}>
                    <Link
                      href={`/control/pipeline/${deal.id}`}
                      draggable={false}
                      style={{
                        color: "inherit",
                        textDecoration: "none",
                      }}
                    >
                      {deal.title}
                    </Link>
                  </h3>
                  <p
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      letterSpacing: "-0.4px",
                      color: "var(--tc-text)",
                      margin: "2px 0 6px",
                    }}
                  >
                    {formatMoney(deal.value, deal.currency)}
                  </p>
                  {(deal.contactName || deal.companyName) && (
                    <p className={styles.cardMeta}>
                      {[deal.contactName, deal.companyName]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {deal.expectedCloseDate && (
                    <p className={styles.cardMeta}>
                      Close {formatCloseDate(deal.expectedCloseDate)}
                    </p>
                  )}
                </article>
              ))}

              {stageDeals.length === 0 && (
                <p
                  className={styles.cardMeta}
                  style={{ textAlign: "center", padding: "10px 0" }}
                >
                  No deals here yet.
                </p>
              )}
            </section>
          );
        })}

        {stages.length === 0 && (
          <p className={styles.cardMeta}>This pipeline has no stages yet.</p>
        )}
      </div>
    </main>
  );
}
