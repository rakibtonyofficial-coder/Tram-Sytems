"use client";

import { useState, type DragEvent } from "react";
import { createDeal, moveDeal } from "./actions";
import styles from "./pipeline.module.css";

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
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{workspaceName}</p>
          <h1 className={styles.title}>{pipelineName}</h1>
          <p className={styles.subtitle}>
            {deals.length} open {deals.length === 1 ? "deal" : "deals"} ·{" "}
            {formatMoney(boardTotal, boardCurrency)} in pipeline
          </p>
        </div>
      </header>

      <form action={createDeal} className={styles.addForm}>
        <input
          name="title"
          placeholder="Deal title"
          required
          className={styles.input}
          aria-label="Deal title"
        />
        <input
          name="value"
          type="number"
          min="0"
          step="0.01"
          placeholder="Value"
          className={styles.inputSmall}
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
        <button type="submit" className={styles.addButton}>
          Add deal
        </button>
      </form>

      <div className={styles.board}>
        {stages.map((stage) => {
          const stageDeals = dealsByStage.get(stage.id) ?? [];
          const stageTotal = stageDeals.reduce(
            (sum, deal) => sum + deal.value,
            0,
          );
          const weightedTotal = stageDeals.reduce(
            (sum, deal) => sum + (deal.value * stage.probability) / 100,
            0,
          );
          const isDragOver = dragOverStageId === stage.id;

          return (
            <section
              key={stage.id}
              className={`${styles.column} ${isDragOver ? styles.columnDragOver : ""}`}
              onDragOver={(event) => handleDragOver(event, stage.id)}
              onDragLeave={() => setDragOverStageId(null)}
              onDrop={(event) => handleDrop(event, stage.id)}
            >
              <header className={styles.columnHeader}>
                <div className={styles.columnTitleRow}>
                  <h2 className={styles.stageName}>{stage.name}</h2>
                  <span className={styles.countBadge}>{stageDeals.length}</span>
                </div>
                <p className={styles.stageStats}>
                  {formatMoney(stageTotal, boardCurrency)} total ·{" "}
                  {formatMoney(weightedTotal, boardCurrency)} weighted (
                  {stage.probability}%)
                </p>
              </header>

              <div className={styles.columnBody}>
                {stageDeals.map((deal) => (
                  <article
                    key={deal.id}
                    className={styles.card}
                    draggable
                    onDragStart={(event) => handleDragStart(event, deal.id)}
                  >
                    <h3 className={styles.cardTitle}>{deal.title}</h3>
                    <p className={styles.cardValue}>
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
                  <p className={styles.emptyColumn}>No deals here yet.</p>
                )}
              </div>
            </section>
          );
        })}

        {stages.length === 0 && (
          <p className={styles.emptyColumn}>
            This pipeline has no stages yet.
          </p>
        )}
      </div>
    </main>
  );
}
