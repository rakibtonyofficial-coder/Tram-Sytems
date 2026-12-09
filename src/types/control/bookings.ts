export const BOOKING_STATUSES = [
  "requested",
  "confirmed",
  "done",
  "cancelled",
  "no_show",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type Booking = {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  title: string;
  service: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: BookingStatus;
  notes: string | null;
  source: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Bookings Pro (migration 20261210100000). Optional because
  // rows selected before that migration runs simply lack them.
  booking_type_id?: string | null;
  assigned_to?: string | null;
};

/** A named, reusable kind of appointment (Bookings Pro). */
export type BookingType = {
  id: string;
  workspace_id: string;
  name: string;
  duration_minutes: number;
  buffer_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

/**
 * One weekday of working hours for one member (Bookings Pro).
 * weekday follows the JS Date.getDay() convention: 0 = Sunday.
 * Times are local wall-clock "HH:MM" strings.
 */
export type BookingAvailability = {
  id: string;
  workspace_id: string;
  user_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  created_at: string;
  updated_at: string;
};

/** A single date a member does not work (Bookings Pro). */
export type BookingDayOff = {
  id: string;
  workspace_id: string;
  user_id: string;
  date: string; // YYYY-MM-DD, local
  note: string | null;
  created_at: string;
};

// Statuses are always shown to the owner in plain words.
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  done: "Done",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export function bookingStatusLabel(status: string): string {
  return (
    BOOKING_STATUS_LABELS[status as BookingStatus] ?? status
  );
}

// Where a booking came from, in plain words.
export function bookingSourceLabel(source: string): string {
  switch (source) {
    case "website":
      return "Website";
    case "manual":
      return "Added by hand";
    default:
      return source;
  }
}
