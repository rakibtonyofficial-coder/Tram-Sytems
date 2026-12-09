import { getWorkspaceContext } from "@/lib/control/workspace";
import { loadBookingsPro } from "@/lib/control/bookings-pro";
import { createClient } from "@/lib/supabase/server";
import { Tag } from "lucide-react";
import {
  createBookingType,
  setBookingTypeActive,
  updateBookingType,
} from "../pro-actions";
import BookingsProNotReadyNotice from "../pro-not-ready";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

/**
 * Booking types (Bookings Pro): the named appointments the
 * team offers — each with a default length and a buffer the
 * double-booking guard keeps clear around every booking.
 * Until the Pro migration runs this page shows its not-live
 * notice and nothing else.
 */
export default async function BookingTypesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const pro = await loadBookingsPro(supabase, context.workspace.id);

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Tag size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Booking types</h1>
        </div>
      </header>

      {!pro.available ? (
        <BookingsProNotReadyNotice />
      ) : (
        <>
          {params.error && (
            <div className={ui.error}>
              Something went wrong saving that type. Please check the fields
              and try again.
            </div>
          )}

          <p className={ui.summaryLine}>
            <strong>{pro.types.filter((t) => t.is_active).length}</strong>{" "}
            active{" "}
            {pro.types.filter((t) => t.is_active).length === 1
              ? "type"
              : "types"}
            {pro.types.some((t) => !t.is_active)
              ? ` · ${pro.types.filter((t) => !t.is_active).length} inactive`
              : ""}
          </p>
          <p className={ui.panelHint}>
            Picking a type on a booking fills in its length and keeps the
            buffer clear around it — the calendar will refuse a second
            booking that lands inside another booking&apos;s buffer. Website
            bookings whose service matches a type name are linked to it
            automatically.
          </p>

          {pro.types.length === 0 ? (
            <div className={ui.emptyPlain}>
              <p className={ui.emptyPlainTitle}>No booking types yet.</p>
              <p className={ui.emptyPlainText}>
                Add the appointments you offer — a discovery call, a
                consultation, a site visit — with the form below. Bookings
                keep working without types; types just make them faster to
                create and safer to schedule.
              </p>
            </div>
          ) : (
            <div>
              {pro.types.map((type) => (
                <div
                  key={type.id}
                  className={ui.listRow}
                  style={{ alignItems: "flex-start" }}
                >
                  <form
                    action={updateBookingType}
                    className={ui.form}
                    style={{ flex: 1, minWidth: 0 }}
                  >
                    <input type="hidden" name="id" value={type.id} />
                    <div className={ui.formRow}>
                      <label className={ui.field}>
                        <span className={ui.label}>Name</span>
                        <input
                          className={ui.input}
                          name="name"
                          defaultValue={type.name}
                          required
                        />
                      </label>
                      <label className={ui.field}>
                        <span className={ui.label}>Length (minutes)</span>
                        <input
                          className={ui.input}
                          type="number"
                          name="duration_minutes"
                          defaultValue={type.duration_minutes}
                          min={5}
                          max={1440}
                          step={5}
                        />
                      </label>
                      <label className={ui.field}>
                        <span className={ui.label}>Buffer (minutes)</span>
                        <input
                          className={ui.input}
                          type="number"
                          name="buffer_minutes"
                          defaultValue={type.buffer_minutes}
                          min={0}
                          max={1440}
                          step={5}
                        />
                      </label>
                    </div>
                    <div className={ui.linkRow} style={{ flexWrap: "wrap" }}>
                      <button type="submit" className={ui.btnQuiet}>
                        Save
                      </button>
                      <span
                        className={`${ui.badge} ${type.is_active ? ui.badgeGreen : ""}`}
                      >
                        {type.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                  </form>
                  <form action={setBookingTypeActive}>
                    <input type="hidden" name="id" value={type.id} />
                    <input
                      type="hidden"
                      name="is_active"
                      value={type.is_active ? "false" : "true"}
                    />
                    <button type="submit" className={ui.btnQuiet}>
                      {type.is_active ? "Deactivate" : "Reactivate"}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}

          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>New booking type</h2>
            <form action={createBookingType} className={ui.form}>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Name *</span>
                  <input
                    className={ui.input}
                    name="name"
                    placeholder="Discovery call, Consultation, Site visit..."
                    required
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Length (minutes)</span>
                  <input
                    className={ui.input}
                    type="number"
                    name="duration_minutes"
                    defaultValue={60}
                    min={5}
                    max={1440}
                    step={5}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Buffer (minutes)</span>
                  <input
                    className={ui.input}
                    type="number"
                    name="buffer_minutes"
                    defaultValue={0}
                    min={0}
                    max={1440}
                    step={5}
                  />
                </label>
              </div>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Add type
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
