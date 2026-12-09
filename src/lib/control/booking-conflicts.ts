/**
 * Bookings Pro — pure conflict + availability logic.
 *
 * CONFLICT RULES (the double-booking guard):
 * - Conflicts are checked PER ASSIGNEE. A booking assigned to
 *   member A only clashes with A's other bookings; an UNASSIGNED
 *   booking only clashes with other unassigned bookings. (Two
 *   different members can legitimately hold appointments at the
 *   same moment; the unassigned pool is one shared pool.)
 * - A booking occupies the half-open range
 *   [starts_at − buffer, ends_at + buffer), where the buffer is
 *   its booking type's buffer_minutes (0 when it has no type).
 *   Half-open means back-to-back appointments whose buffered
 *   ranges only touch at an endpoint do NOT conflict.
 * - CANCELLED bookings free their slot and never conflict.
 *   Every other status (requested, confirmed, done, no_show)
 *   occupies its slot — a no-show still held the time, and a
 *   requested booking is a hold the team may confirm.
 * - Unscheduled bookings (no starts_at) never conflict.
 *
 * AVAILABILITY WARNINGS (never a block):
 * - A member with NO weekly hours set at all is treated as
 *   always available — no hours warnings.
 * - If the member has SOME weekly hours, a booking on a weekday
 *   with no hours, or outside that day's hours, warns.
 * - A booking on one of the member's days off always warns.
 * - All comparisons use the LOCAL wall clock of the runtime,
 *   matching how the rest of the bookings UI formats times.
 */

export type ConflictBooking = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: string;
  assignedTo: string | null;
  bufferMinutes: number;
};

export type ConflictCandidate = {
  /** The booking being saved, when editing — it never clashes with itself. */
  id?: string | null;
  startsAt: string;
  endsAt: string;
  assignedTo: string | null;
  bufferMinutes: number;
};

const MINUTE_MS = 60 * 1000;

export function occupiedRangeMs(
  startsAt: string,
  endsAt: string,
  bufferMinutes: number,
): { start: number; end: number } {
  const buffer = Math.max(0, bufferMinutes) * MINUTE_MS;
  return {
    start: new Date(startsAt).getTime() - buffer,
    end: new Date(endsAt).getTime() + buffer,
  };
}

/** The existing bookings that clash with the candidate slot. */
export function findBookingConflicts(
  candidate: ConflictCandidate,
  existing: ConflictBooking[],
): ConflictBooking[] {
  const cand = occupiedRangeMs(
    candidate.startsAt,
    candidate.endsAt,
    candidate.bufferMinutes,
  );
  if (Number.isNaN(cand.start) || Number.isNaN(cand.end)) return [];

  return existing.filter((booking) => {
    if (candidate.id && booking.id === candidate.id) return false;
    if (booking.status === "cancelled") return false;
    if ((booking.assignedTo ?? null) !== (candidate.assignedTo ?? null)) {
      return false;
    }
    const range = occupiedRangeMs(
      booking.startsAt,
      booking.endsAt,
      booking.bufferMinutes,
    );
    if (Number.isNaN(range.start) || Number.isNaN(range.end)) return false;
    // Half-open overlap: ranges that only touch at an endpoint
    // (one ends exactly when the other begins) do not conflict.
    return cand.start < range.end && range.start < cand.end;
  });
}

export type AvailabilityHours = {
  /** JS convention: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Local wall-clock "HH:MM". */
  startTime: string;
  endTime: string;
};

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function pad(value: number): string {
  return `${value}`.padStart(2, "0");
}

/** Local YYYY-MM-DD for a date — the key days off are stored by. */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function parseTimeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Warnings for placing a booking with a member whose availability
 * is known. `availability` is that member's weekly hours (empty =
 * always available); `daysOff` is that member's day-off dates
 * (YYYY-MM-DD, local). Returns human-readable warning strings —
 * empty when the slot sits comfortably inside the member's hours.
 */
export function availabilityWarnings(input: {
  startsAt: string;
  endsAt: string;
  availability: AvailabilityHours[];
  daysOff: string[];
}): string[] {
  const warnings: string[] = [];
  const start = new Date(input.startsAt);
  const end = new Date(input.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return warnings;
  }

  if (input.daysOff.includes(localDateKey(start))) {
    warnings.push("Falls on a day off for the assigned member.");
  }

  if (input.availability.length > 0) {
    const weekday = start.getDay();
    const row = input.availability.find((r) => r.weekday === weekday);
    if (!row) {
      warnings.push(
        `Outside working hours — no hours are set for ${WEEKDAY_NAMES[weekday]}s.`,
      );
    } else {
      const startMin = parseTimeToMinutes(row.startTime);
      const endMin = parseTimeToMinutes(row.endTime);
      const startsBefore = startMin !== null && minutesOfDay(start) < startMin;
      const endsAfter =
        endMin !== null &&
        (localDateKey(end) !== localDateKey(start) ||
          minutesOfDay(end) > endMin);
      if (startsBefore || endsAfter) {
        warnings.push(
          `Outside working hours — ${WEEKDAY_NAMES[weekday]} hours are ${row.startTime.slice(0, 5)}–${row.endTime.slice(0, 5)}.`,
        );
      }
    }
  }

  return warnings;
}
