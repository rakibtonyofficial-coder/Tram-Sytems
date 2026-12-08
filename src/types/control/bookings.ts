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
