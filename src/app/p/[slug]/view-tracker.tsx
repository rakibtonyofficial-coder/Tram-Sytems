"use client";

import { useEffect } from "react";
import { recordPageView } from "./actions";

export default function ViewTracker({
  pageId = null,
  stepId = null,
}: {
  pageId?: string | null;
  stepId?: string | null;
}) {
  useEffect(() => {
    void recordPageView(pageId, stepId).catch(() => {
      // Best effort only.
    });
  }, [pageId, stepId]);

  return null;
}
