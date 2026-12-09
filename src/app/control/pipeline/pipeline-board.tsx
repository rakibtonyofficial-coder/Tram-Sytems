"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type MouseEvent } from "react";
import Drawer from "../ui/drawer";
import SubmitButton from "../ui/submit-button";
import { createDeal, moveDeal } from "./actions";
import { LOST_REASONS } from "@/lib/control/sales";
import { SquareKanban } from "lucide-react";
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

export type PipelineOption = {
  id: string;
  name: string;
};

export type PipelineBoardProps = {
  pipelineName: string;
  pipelineId: string;
  pipelines: PipelineOption[];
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
  pipelineId,
  pipelines,
  workspaceName,
  stages,
  deals,
  contacts,
  defaultContactId,
}: PipelineBoardProps) {
  const router = useRouter();
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [activeDeal, setActiveDeal] = useState<PipelineDeal | null>(null);
  // Lost-reason capture in the quick-view drawer: clicking "Mark lost"
  // first opens this small confirm area, so the reason is recorded
  // with the move (a plain drag has no confirm point — the reason can
  // still be added later from the deal page).
  const [lostPromptOpen, setLostPromptOpen] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [lostNote, setLostNote] = useState("");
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
    setLostPromptOpen(false);
  }

  function confirmLost(deal: PipelineDeal, stageId: string) {
    const formData = new FormData();
    formData.set("deal_id", deal.id);
    formData.set("stage_id", stageId);
    if (lostReason) formData.set("lost_reason", lostReason);
    if (lostNote.trim()) formData.set("lost_note", lostNote.trim());
    void moveDeal(formData);
    setActiveDeal(null);
    setLostPromptOpen(false);
    setLostReason("");
    setLostNote("");
  }

  function switchPipeline(nextId: string) {
    if (nextId === pipelineId) return;
    const query = new URLSearchParams({ pipeline: nextId });
    if (defaultContactId) query.set("contact", defaultContactId);
    router.push(`/control/pipeline?${query.toString()}`);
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
      <div className={styles.pageHead}>
        <div className={styles.pageHeadMain}>
          <span className={styles.pageHeadIcon}>
            <SquareKanban size={19} strokeWidth={1.8} />
          </span>
          <h1 className={styles.pageHeadTitle}>{pipelineName}</h1>
        </div>
        <div className={styles.toolbar}>
          {pipelines.length > 1 && (
            <select
              className={styles.quietSelect}
              value={pipelineId}
              onChange={(event) => switchPipeline(event.target.value)}
              aria-label="Switch pipeline"
            >
              {pipelines.map((pipeline) => (
                <option key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </option>
              ))}
            </select>
          )}
          <Link href="/control/sales/pipelines" className={styles.btnQuiet}>
            Manage pipelines
          </Link>
        </div>
      </div>
      <p className={styles.docSubtitle}>
        {workspaceName} — drag deals between stages to keep the pipeline
        honest.
      </p>

      <p className={styles.summaryLine}>
        <strong>{deals.length}</strong> open deal
        {deals.length === 1 ? "" : "s"} across {stages.length} stages ·{" "}
        <strong>{formatMoney(boardTotal, boardCurrency)}</strong> pipeline
        value · <strong>{formatMoney(weightedTotal, boardCurrency)}</strong>{" "}
        weighted
      </p>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Add a deal</h2>
        <p className={styles.panelHint}>
          New deals land on the board in the stage you pick.
        </p>
        <form action={createDeal} className={styles.toolbar}>
          <input
            name="title"
            placeholder="Deal title"
            required
            className={`${styles.quietInput} ${styles.grow}`}
            aria-label="Deal title"
          />
          <input
            name="value"
            type="number"
            min="0"
            step="0.01"
            placeholder="Value"
            className={styles.quietInput}
            style={{ width: 130 }}
            aria-label="Deal value"
          />
          <select
            name="stage_id"
            required
            defaultValue={stages[0]?.id ?? ""}
            className={styles.quietSelect}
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
            className={styles.quietSelect}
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

      <div className={styles.pipeBoard}>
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
              className={styles.pipeColumn}
              style={
                isDragOver
                  ? {
                      background: "rgba(217, 45, 32, 0.08)",
                      boxShadow: "inset 0 0 0 1px rgba(217, 45, 32, 0.5)",
                    }
                  : undefined
              }
              onDragOver={(event) => handleDragOver(event, stage.id)}
              onDragLeave={() => setDragOverStageId(null)}
              onDrop={(event) => handleDrop(event, stage.id)}
            >
              <header className={styles.pipeColumnHead}>
                <h2 className={styles.pipeColumnTitle}>{stage.name}</h2>
                <span className={styles.pipeColumnMeta}>
                  {stageDeals.length} ·{" "}
                  {formatMoney(stageTotal, boardCurrency)}
                </span>
              </header>

              <p className={styles.cardMeta} style={{ padding: "0 4px" }}>
                {formatMoney(weightedStageTotal, boardCurrency)} weighted (
                {stage.probability}%)
              </p>

              {stageDeals.map((deal) => (
                <article
                  key={deal.id}
                  className={styles.pipeCard}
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
        onClose={() => {
          setActiveDeal(null);
          setLostPromptOpen(false);
        }}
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
                  onClick={() => setLostPromptOpen(true)}
                >
                  Mark lost
                </button>
              )}
            </div>
            {lostPromptOpen && lostStage && (
              <div style={{ marginTop: 14 }}>
                <hr className={styles.divider} />
                <p className={styles.label} style={{ margin: "6px 0 10px" }}>
                  Why was this deal lost?
                </p>
                <select
                  className={styles.quietSelect}
                  style={{ width: "100%", marginBottom: 8 }}
                  value={lostReason}
                  onChange={(event) => setLostReason(event.target.value)}
                  aria-label="Lost reason"
                >
                  <option value="">Lost reason (optional)</option>
                  {LOST_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
                <input
                  className={styles.quietInput}
                  style={{ width: "100%", marginBottom: 10 }}
                  placeholder="Note (optional) — e.g. went with Acme on price"
                  value={lostNote}
                  onChange={(event) => setLostNote(event.target.value)}
                  aria-label="Lost note"
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`${styles.btnPrimary} ${styles.btnSmall}`}
                    onClick={() => confirmLost(activeDeal, lostStage.id)}
                  >
                    Confirm lost
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                    onClick={() => setLostPromptOpen(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </main>
  );
}
