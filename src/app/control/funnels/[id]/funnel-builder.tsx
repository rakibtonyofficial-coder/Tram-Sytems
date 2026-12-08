"use client";

import {
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { PageSection } from "@/types/control/pages";
import BuilderShell from "../../pages/builder-shell";
import type { FormOption } from "../../pages/section-editor";
import {
  deleteStep,
  moveStep,
  renameStep,
  updateStepSections,
} from "../actions";
import SubmitButton from "../../ui/submit-button";
import ui from "../../ui/ui.module.css";

export type FunnelStepData = {
  id: string;
  name: string;
  sections: PageSection[];
};

/**
 * Funnel step editor on the shared drag & drop BuilderShell: step
 * tabs switch which step the canvas edits, while step management
 * (rename / move / delete) keeps using the existing server
 * actions, and step content saves through updateStepSections —
 * one explicit Save per step, exactly like the page builder.
 * Unsaved edits are kept per step while switching tabs; saving (or
 * any step action) posts and reloads from the server, as before.
 */
export default function FunnelBuilder({
  funnelId,
  funnelName,
  accent,
  steps,
  forms,
}: {
  funnelId: string;
  funnelName: string;
  accent?: string;
  steps: FunnelStepData[];
  forms: FormOption[];
}) {
  const [activeStepId, setActiveStepId] = useState<string | null>(
    steps[0]?.id ?? null
  );
  // Sections per step, keyed by step id, seeded lazily from the
  // server data so edits survive tab switches within the session.
  const [sectionsByStep, setSectionsByStep] = useState<
    Record<string, PageSection[]>
  >({});

  if (steps.length === 0) {
    return (
      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Steps</h2>
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No steps yet</p>
          <p className={ui.emptyText}>
            Add the first step below — a landing step is a good place to
            start.
          </p>
        </div>
      </section>
    );
  }

  const activeIndex = Math.max(
    0,
    steps.findIndex((step) => step.id === activeStepId)
  );
  const activeStep = steps[activeIndex];
  const activeSections =
    sectionsByStep[activeStep.id] ??
    (Array.isArray(activeStep.sections) ? activeStep.sections : []);

  const setActiveSections: Dispatch<SetStateAction<PageSection[]>> = (
    update
  ) => {
    setSectionsByStep((prev) => {
      const current =
        prev[activeStep.id] ??
        (Array.isArray(activeStep.sections) ? activeStep.sections : []);
      const next =
        typeof update === "function"
          ? (update as (value: PageSection[]) => PageSection[])(current)
          : update;
      if (next === current) return prev;
      return { ...prev, [activeStep.id]: next };
    });
  };

  return (
    <section className={ui.panel}>
      {/* ── Step tabs ─────────────────────────────────────────── */}
      <div
        className={ui.toolbar}
        style={{ marginBottom: 16, flexWrap: "wrap" }}
        role="tablist"
        aria-label="Funnel steps"
      >
        {steps.map((step, index) => (
          <button
            key={step.id}
            type="button"
            role="tab"
            aria-selected={index === activeIndex}
            className={
              index === activeIndex
                ? `${ui.btnPrimary} ${ui.btnSmall}`
                : `${ui.btnGhost} ${ui.btnSmall}`
            }
            onClick={() => setActiveStepId(step.id)}
          >
            Step {index + 1}: {step.name}
          </button>
        ))}
      </div>

      {/* ── Active step management (existing server actions) ──── */}
      <div className={ui.toolbar} style={{ marginBottom: 16 }}>
        <h2 className={ui.panelTitle} style={{ margin: 0 }}>
          Step {activeIndex + 1}: {activeStep.name}
        </h2>
        <span className={ui.grow} />
        <form action={moveStep}>
          <input type="hidden" name="step_id" value={activeStep.id} />
          <input type="hidden" name="funnel_id" value={funnelId} />
          <input type="hidden" name="direction" value="up" />
          <SubmitButton
            label="↑ Move up"
            pendingLabel="Moving…"
            className={`${ui.btnGhost} ${ui.btnSmall}`}
            disabled={activeIndex === 0}
          />
        </form>
        <form action={moveStep}>
          <input type="hidden" name="step_id" value={activeStep.id} />
          <input type="hidden" name="funnel_id" value={funnelId} />
          <input type="hidden" name="direction" value="down" />
          <SubmitButton
            label="↓ Move down"
            pendingLabel="Moving…"
            className={`${ui.btnGhost} ${ui.btnSmall}`}
            disabled={activeIndex === steps.length - 1}
          />
        </form>
        <form action={deleteStep}>
          <input type="hidden" name="step_id" value={activeStep.id} />
          <input type="hidden" name="funnel_id" value={funnelId} />
          <SubmitButton
            label="Delete step"
            pendingLabel="Deleting…"
            className={`${ui.btnDanger} ${ui.btnSmall}`}
          />
        </form>
      </div>

      <form action={renameStep} style={{ marginBottom: 16 }}>
        <input type="hidden" name="step_id" value={activeStep.id} />
        <input type="hidden" name="funnel_id" value={funnelId} />
        <div className={ui.toolbar}>
          <input
            key={activeStep.id}
            className={`${ui.input} ${ui.grow}`}
            name="name"
            defaultValue={activeStep.name}
            aria-label="Step name"
          />
          <SubmitButton
            label="Rename step"
            pendingLabel="Saving…"
            className={`${ui.btnGhost} ${ui.btnSmall}`}
          />
        </div>
      </form>

      <p className={ui.panelHint}>
        Drag blocks on the canvas to reorder — drag elements from the
        Elements panel to add them, or use the Outline list. Then save
        this step&apos;s content.
      </p>

      {/* ── Step content: the shared drag & drop canvas ───────── */}
      <form action={updateStepSections} className={ui.form}>
        <input type="hidden" name="step_id" value={activeStep.id} />
        <input type="hidden" name="funnel_id" value={funnelId} />
        <input
          type="hidden"
          name="sections_json"
          value={JSON.stringify(activeSections)}
        />
        <BuilderShell
          key={activeStep.id}
          sections={activeSections}
          setSections={setActiveSections}
          siteName={funnelName}
          accent={accent}
          forms={forms}
          canvasEmptyTitle="This step is empty"
        />
        <div>
          <SubmitButton label="Save step content" pendingLabel="Saving…" />
        </div>
      </form>
    </section>
  );
}
