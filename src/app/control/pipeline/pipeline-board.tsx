"use client";

import Link from "next/link";
import { useRef, useState, type DragEvent, type MouseEvent } from "react";
import Drawer from "../ui/drawer";
import SubmitButton from "../ui/submit-button";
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
  ownerName: string | null;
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
  defaultContactId?: string | null;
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
  defaultContactId,
}: PipelineBoardProps) {
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [activeDeal, setActiveDeal] = useState<PipelineDeal | null>(null);
  // True from dragstart until just after dragend, so the click a
  // cancelled drag can leave behind never opens the quick-view drawer.
  const dragInProgress = useRef(false);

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
  const boardCurrency = deals[0]?.currency ?? "EUR";
  const boardTotal = deals.reduce((sum, deal) => sum + deal.value, 0);

  const probabilityByStage = new Map(
    stages.map((stage) => [stage.id, stage.probability])
  );
  const weightedTotal = deals.reduce(
    (sum, deal) =>
      sum + (deal.value * (probabilityByStage.get(deal.stageId) ?? 0)) / 100,
    0
  );

  // Quick-view drawer: neighbours of the active deal's stage plus the
  // Won/Lost stages (identified by name, the same rule moveDeal uses
  // to derive deal status).
  const activeStageIndex = activeDeal
    ? stages.findIndex((stage) => stage.id === activeDeal.stageId)
    : -1;
  const activeStage =
    activeStageIndex >= 0 ? stages[activeStageIndex] : null;
  const prevStage = activeStageIndex > 0 ? stages[activeStageIndex - 1] : null;
  const nextStage =
    activeStageIndex >= 0 && activeStageIndex < stages.length - 1
      ? stages[activeStageIndex + 1]
      : null;
  const wonStage =
    stages.find((stage) => stage.name.trim().toLowerCase() === "won") ?? null;
  const lostStage =
    stages.find((stage) => stage.name.trim().toLowerCase() === "lost") ??
    null;

  function handleDragStart(event: DragEvent<HTMLElement>, dealId: string) {
    dragInProgress.current = true;
    event.dataTransfer.setData("text/plain", dealId);
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDragEnd() {
    // Clear on the next tick: a click dispatched right after dragend
    // (cancelled drag) still sees the flag and is ignored.
    window.setTimeout(() => {
      dragInProgress.current = false;
    }, 0);
  }

  // A plain click on the card body opens the quick-view drawer. Clicks
  // on the title link keep navigating, and a click that belongs to a
  // drag never opens it.
  function handleCardClick(
    event: MouseEvent<HTMLElement>,
    deal: PipelineDeal,
  ) {
    if (dragInProgress.current) return;
    const target = event.target as HTMLElement;
    if (target.closest("a, button, input, select, textarea")) return;
    setActiveDeal(deal);
  }

  // Quick stage move from the drawer — same server action and payload
  // the drag-and-drop path uses.
  function quickMove(deal: PipelineDeal, stageId: string) {
    if (deal.stageId === stageId) return;
    const formData = new FormData();
    formData.set("deal_id", deal.id);
    formData.set("stage_id", stageId);
    void moveDeal(formData);
    setActiveDeal(null);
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
          <p className={styles.kicker}>Brand You Brain / Sales Pipeline</p>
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
            defaultValue={defaultContactId ?? ""}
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
          <SubmitButton
            label="Add deal"
            className={`${styles.btnPrimary} ${styles.btnSmall}`}
          />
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
                      borderColor: "rgba(217, 45, 32, 0.65)",
                      background: "rgba(217, 45, 32, 0.08)",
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
                  onDragEnd={handleDragEnd}
                  onClick={(event) => handleCardClick(event, deal)}
                  style={{ cursor: "pointer" }}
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

      <Drawer
        open={activeDeal !== null}
        onClose={() => setActiveDeal(null)}
        title={activeDeal?.title ?? ""}
        subtitle={
          activeDeal
            ? [activeDeal.contactName, activeDeal.companyName]
                .filter(Boolean)
                .join(" · ") || null
            : null
        }
        footer={
          activeDeal ? (
            <Link
              href={`/control/pipeline/${activeDeal.id}`}
              className={`${styles.btnPrimary} ${styles.btnSmall}`}
            >
              Open deal
            </Link>
          ) : undefined
        }
      >
        {activeDeal && (
          <div>
            <p
              style={{
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: "-0.6px",
                color: "var(--tc-text)",
                margin: "0 0 14px",
              }}
            >
              {formatMoney(activeDeal.value, activeDeal.currency)}
            </p>

            <div
              className={styles.linkRow}
              style={{ flexWrap: "wrap", marginBottom: 18 }}
            >
              {activeStage && (
                <span className={`${styles.badge} ${styles.badgePurple}`}>
                  {activeStage.name}
                </span>
              )}
              {activeDeal.expectedCloseDate && (
                <span className={styles.badge}>
                  Close {formatCloseDate(activeDeal.expectedCloseDate)}
                </span>
              )}
            </div>

            <div style={{ marginBottom: 14 }}>
              <p className={styles.label} style={{ margin: "0 0 4px" }}>
                Owner
              </p>
              <div style={{ fontSize: 13, color: "var(--tc-text)" }}>
                {activeDeal.ownerName ?? "Unassigned"}
              </div>
            </div>

            <hr className={styles.divider} />

            <p className={styles.label} style={{ margin: "6px 0 10px" }}>
              Move stage
            </p>
            <div
              style={{
                display: "flex",
                gap: 8,
                flexWrap: "wrap",
                marginBottom: 12,
              }}
            >
              <button
                type="button"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
                disabled={!prevStage}
                onClick={() => prevStage && quickMove(activeDeal, prevStage.id)}
              >
                ← {prevStage ? prevStage.name : "Previous"}
              </button>
              <button
                type="button"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
                disabled={!nextStage}
                onClick={() => nextStage && quickMove(activeDeal, nextStage.id)}
              >
                {nextStage ? nextStage.name : "Next"} →
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {wonStage && activeDeal.stageId !== wonStage.id && (
                <button
                  type="button"
                  className={`${styles.btnGhost} ${styles.btnSmall}`}
                  onClick={() => quickMove(activeDeal, wonStage.id)}
                >
                  Mark won
                </button>
              )}
              {lostStage && activeDeal.stageId !== lostStage.id && (
                <button
                  type="button"
                  className={`${styles.btnGhost} ${styles.btnSmall}`}
                  onClick={() => quickMove(activeDeal, lostStage.id)}
                >
                  Mark lost
                </button>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </main>
  );
}
