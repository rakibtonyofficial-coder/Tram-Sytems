"use client";

import { useEffect, useState } from "react";
import type { PublicFunnel } from "@/types/control/pages";
import type { PublicForm } from "@/types/control/forms";
import { recordPageView } from "./actions";
import SectionRenderer from "./sections";
import styles from "./go.module.css";

export default function FunnelViewer({
  funnel,
  formsById,
}: {
  funnel: PublicFunnel;
  formsById: Record<string, PublicForm | null>;
}) {
  const steps = Array.isArray(funnel.steps) ? funnel.steps : [];
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];

  // Log a view each time a step is shown (best effort).
  useEffect(() => {
    if (!step) return;
    void recordPageView(null, step.id).catch(() => {
      // View counts are best-effort only.
    });
  }, [step]);

  if (!step) {
    return (
      <div className={styles.notAvailable}>
        <h1>This funnel has no steps yet</h1>
        <p>Please check back soon, or contact the business directly.</p>
      </div>
    );
  }

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const progress = steps.length > 0 ? ((stepIndex + 1) / steps.length) * 100 : 0;

  return (
    <>
      <div className={styles.progress}>
        <p className={styles.progressLabel}>
          Step {stepIndex + 1} of {steps.length} — {step.name}
        </p>
        <div className={styles.progressTrack}>
          <div className={styles.progressFill} style={{ width: `${progress}%` }} />
        </div>
      </div>

      <SectionRenderer
        sections={Array.isArray(step.sections) ? step.sections : []}
        formsById={formsById}
        stepId={step.id}
      />

      <div className={styles.stepNav}>
        <button
          type="button"
          className={styles.navButton}
          disabled={isFirst}
          onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
        >
          ← Back
        </button>
        {!isLast && (
          <button
            type="button"
            className={styles.navButtonPrimary}
            onClick={() =>
              setStepIndex((current) => Math.min(steps.length - 1, current + 1))
            }
          >
            Continue →
          </button>
        )}
      </div>
    </>
  );
}
