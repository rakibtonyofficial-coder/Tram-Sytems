import { bookingStatusLabel } from "@/types/control/bookings";
import ui from "../ui/ui.module.css";

export function bookingStatusBadgeClass(status: string): string {
  switch (status) {
    case "confirmed":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "requested":
      return `${ui.badge} ${ui.badgeAmber}`;
    case "cancelled":
      return `${ui.badge} ${ui.badgeRed}`;
    case "done":
      return `${ui.badge} ${ui.badgePurple}`;
    default:
      return ui.badge;
  }
}

export default function BookingStatusPill({ status }: { status: string }) {
  return (
    <span className={bookingStatusBadgeClass(status)}>
      {bookingStatusLabel(status)}
    </span>
  );
}
