/**
 * Shared date + time-entry maths for the People pages
 * (directory and person detail). Week boundaries follow the
 * Time Tracking page: the week starts on Monday (UTC dates).
 */

export function mondayOf(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  const diff = (date.getUTCDay() + 6) % 7; // days since Monday
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function monthStartOf(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

export function monthEndOf(dateStr: string): string {
  const start = new Date(`${monthStartOf(dateStr)}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() + 1);
  start.setUTCDate(0);
  return start.toISOString().slice(0, 10);
}

export type TimedEntry = {
  minutes: number | null;
  started_at?: string | null;
};

/**
 * Minutes an entry contributes: the recorded minutes for a
 * stopped entry, or the elapsed time so far for a running one
 * (minutes IS NULL with a started_at — the timer convention
 * from the Projects depth migration).
 */
export function entryMinutes(entry: TimedEntry, nowMs: number): number {
  if (entry.minutes != null) return entry.minutes;
  if (entry.started_at) {
    const startedMs = new Date(entry.started_at).getTime();
    if (Number.isFinite(startedMs)) {
      return Math.max(0, Math.floor((nowMs - startedMs) / 60000));
    }
  }
  return 0;
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** Money stored as integer cents, shown in major units. */
export function formatMoney(cents: number, currency: string): string {
  return `${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}
