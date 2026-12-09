import {
  availabilityWarnings,
  findBookingConflicts,
  type ConflictBooking,
} from "@/lib/control/booking-conflicts";
import type {
  Booking,
  BookingAvailability,
  BookingDayOff,
  BookingType,
} from "@/types/control/bookings";
import { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Bookings Pro data (types, availability, days off) with the
 * fail-soft contract every Bookings Pro surface shares: until
 * the 20261210100000 migration runs, the booking_types probe
 * errors and `available` is false — callers then behave
 * exactly like Bookings v1 and never write the new columns.
 */
export type BookingsProData = {
  available: boolean;
  types: BookingType[];
  typesById: Map<string, BookingType>;
  availability: BookingAvailability[];
  daysOff: BookingDayOff[];
};

const NOT_AVAILABLE: BookingsProData = {
  available: false,
  types: [],
  typesById: new Map(),
  availability: [],
  daysOff: [],
};

export async function loadBookingsPro(
  supabase: SupabaseServerClient,
  workspaceId: string,
): Promise<BookingsProData> {
  const { data: typeRows, error } = await supabase
    .from("booking_types")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("name", { ascending: true });
  if (error) return NOT_AVAILABLE;

  const types = (typeRows ?? []) as BookingType[];
  const [{ data: availabilityRows }, { data: dayOffRows }] = await Promise.all([
    supabase
      .from("booking_availability")
      .select("*")
      .eq("workspace_id", workspaceId),
    supabase
      .from("booking_days_off")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("date", { ascending: true }),
  ]);

  return {
    available: true,
    types,
    typesById: new Map(types.map((t) => [t.id, t])),
    availability: (availabilityRows ?? []) as BookingAvailability[],
    daysOff: (dayOffRows ?? []) as BookingDayOff[],
  };
}

export function bufferForType(
  pro: BookingsProData,
  typeId: string | null | undefined,
): number {
  if (!typeId) return 0;
  return pro.typesById.get(typeId)?.buffer_minutes ?? 0;
}

/**
 * The server-side double-booking guard. Fetches the scheduled,
 * non-cancelled bookings around the candidate slot (a generous
 * ±2 day window — buffers are capped at a day) and runs the
 * pure per-assignee overlap check over them.
 */
export async function findConflictsForSlot(
  supabase: SupabaseServerClient,
  workspaceId: string,
  pro: BookingsProData,
  candidate: {
    id?: string | null;
    startsAt: string;
    endsAt: string;
    assignedTo: string | null;
    typeId: string | null;
  },
): Promise<ConflictBooking[]> {
  const windowMs = 2 * 24 * 60 * 60 * 1000;
  const from = new Date(
    new Date(candidate.startsAt).getTime() - windowMs,
  ).toISOString();
  const to = new Date(
    new Date(candidate.endsAt).getTime() + windowMs,
  ).toISOString();

  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .neq("status", "cancelled")
    .not("starts_at", "is", null)
    .lt("starts_at", to)
    .gt("ends_at", from)
    .limit(500);
  if (error || !data) return [];

  const existing: ConflictBooking[] = (data as Booking[])
    .filter((b) => b.starts_at && b.ends_at)
    .map((b) => ({
      id: b.id,
      title: b.title,
      startsAt: b.starts_at as string,
      endsAt: b.ends_at as string,
      status: b.status,
      assignedTo: b.assigned_to ?? null,
      bufferMinutes: bufferForType(pro, b.booking_type_id),
    }));

  return findBookingConflicts(
    {
      id: candidate.id ?? null,
      startsAt: candidate.startsAt,
      endsAt: candidate.endsAt,
      assignedTo: candidate.assignedTo,
      bufferMinutes: bufferForType(pro, candidate.typeId),
    },
    existing,
  );
}

/**
 * Availability warnings for one booking under Bookings Pro —
 * empty unless the booking is scheduled AND assigned to a
 * member whose availability says the slot is a problem.
 */
export function warningsForBooking(
  pro: BookingsProData,
  booking: Pick<Booking, "starts_at" | "ends_at" | "assigned_to" | "status">,
): string[] {
  if (!pro.available) return [];
  if (!booking.starts_at || !booking.ends_at) return [];
  if (!booking.assigned_to) return [];
  if (booking.status === "cancelled") return [];
  return availabilityWarnings({
    startsAt: booking.starts_at,
    endsAt: booking.ends_at,
    availability: pro.availability
      .filter((row) => row.user_id === booking.assigned_to)
      .map((row) => ({
        weekday: row.weekday,
        startTime: row.start_time,
        endTime: row.end_time,
      })),
    daysOff: pro.daysOff
      .filter((row) => row.user_id === booking.assigned_to)
      .map((row) => row.date),
  });
}

/** "Tue, Jan 6 · 10:00 AM" — how conflict errors name a slot. */
export function describeSlot(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

export function describeConflict(conflict: ConflictBooking): string {
  return `"${conflict.title}" (${describeSlot(conflict.startsAt)})`;
}
