"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import skel from "../ui/skeleton.module.css";

/**
 * Defers mounting heavy children until the placeholder scrolls
 * near the viewport. Used by the template gallery: the page paints
 * instantly with skeleton cards, and each card's full section-tree
 * preview only renders when it is about to be seen — mounting all
 * of them up front was the gallery's main jank source.
 */
export default function LazyMount({
  children,
  height = 190,
  label = "Loading preview",
}: {
  children: ReactNode;
  height?: number;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined"
  );

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "260px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  if (visible) return <>{children}</>;

  return (
    <div
      ref={ref}
      role="status"
      aria-label={label}
      style={{
        height,
        borderRadius: 10,
        background: "var(--tc-surface-muted, #F1EEEA)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 16,
      }}
    >
      <div className={skel.bar} style={{ width: "58%", height: 16 }} />
      <div className={skel.bar} style={{ width: "82%", height: 10 }} />
      <div className={skel.bar} style={{ width: "44%", height: 10 }} />
      <div
        className={skel.bar}
        style={{ width: 110, height: 26, borderRadius: 999, marginTop: 6 }}
      />
    </div>
  );
}
