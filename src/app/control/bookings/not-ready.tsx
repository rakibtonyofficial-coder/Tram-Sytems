import ui from "../ui/ui.module.css";

/**
 * Shown instead of an error when the bookings table is not in
 * the database yet (the migration has not been run) — the same
 * friendly pattern as the CRM not-ready notice.
 */
export default function BookingsNotReadyNotice() {
  return (
    <div className={ui.notice}>
      Bookings are not switched on yet. Run the Bookings migration
      (supabase/migrations/20261209033000_bookings.sql) in the Supabase SQL
      Editor, then reload this page.
    </div>
  );
}
