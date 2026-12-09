import ui from "../ui/ui.module.css";

/**
 * Shown on the Bookings Pro surfaces (Types, Availability)
 * until the Pro migration has run — the features honestly do
 * not exist before then, so the pages say so instead of
 * rendering empty shells.
 */
export default function BookingsProNotReadyNotice() {
  return (
    <div className={ui.notice}>
      Booking types and availability are not switched on yet. Run the
      Bookings Pro migration (supabase/migrations/20261210100000_bookings_pro.sql)
      in the Supabase SQL Editor, then reload this page. Until then, bookings
      work exactly as before — calendar, list and requests are unaffected.
    </div>
  );
}
