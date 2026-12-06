"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import ui from "../ui/ui.module.css";

const STORAGE_KEY = "tc-recent-searches";
const MAX_RECENT = 6;

function parseRecent(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && item.trim() !== ""
    );
  } catch {
    return [];
  }
}

function readRecent(): string[] {
  try {
    return parseRecent(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

function subscribeToStorage(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getStorageSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerSnapshot(): string | null {
  return null;
}

/**
 * Recent-searches chips + recorder.
 *
 * - Without props: reads `tc-recent-searches` from localStorage and renders
 *   chips linking back to /control/search?q=<term>.
 * - With `record`: stores that query (deduped, newest first, max 6) and
 *   renders nothing — used on the results view.
 */
export default function RecentSearches({ record }: { record?: string }) {
  const raw = useSyncExternalStore(
    subscribeToStorage,
    getStorageSnapshot,
    getServerSnapshot
  );

  useEffect(() => {
    if (record === undefined) return;
    const term = record.trim();
    if (!term) return;
    const next = [
      term,
      ...readRecent().filter(
        (existing) => existing.toLowerCase() !== term.toLowerCase()
      ),
    ].slice(0, MAX_RECENT);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable (private mode / quota) — recents are optional.
    }
  }, [record]);

  if (record !== undefined) return null;

  const items = parseRecent(raw);
  if (items.length === 0) return null;

  return (
    <div>
      <p className={ui.label} style={{ marginBottom: 10 }}>
        Recent searches
      </p>
      <div className={ui.toolbar}>
        {items.map((term) => (
          <Link
            key={term}
            href={`/control/search?q=${encodeURIComponent(term)}`}
            className={`${ui.badge} ${ui.badgePurple}`}
            style={{
              textDecoration: "none",
              textTransform: "none",
              letterSpacing: 0,
              fontSize: 12,
              padding: "6px 14px",
            }}
          >
            {term}
          </Link>
        ))}
      </div>
    </div>
  );
}
