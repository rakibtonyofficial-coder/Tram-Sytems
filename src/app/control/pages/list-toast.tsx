"use client";

import { useEffect, useRef } from "react";

/**
 * Tiny transient toast for the Websites section lists: shows an
 * optimistic-action failure (or a short confirmation) and clears
 * itself. Rendered by the list components that own the state.
 */
export default function ListToast({
  note,
  onDone,
}: {
  note: { text: string; error?: boolean } | null;
  onDone: () => void;
}) {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => onDoneRef.current(), 3600);
    return () => clearTimeout(timer);
  }, [note]);

  if (!note) return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        right: 18,
        bottom: 18,
        zIndex: 80,
        maxWidth: 340,
        padding: "11px 14px",
        borderRadius: 10,
        fontSize: 13,
        fontWeight: 600,
        color: "#FFFFFF",
        background: note.error ? "#B42318" : "#12805C",
        boxShadow: "0 10px 30px rgba(45, 35, 28, 0.25)",
      }}
    >
      {note.text}
    </div>
  );
}
