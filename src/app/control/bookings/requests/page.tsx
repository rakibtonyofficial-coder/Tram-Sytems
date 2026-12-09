import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  loadBookingsPro,
  warningsForBooking,
} from "@/lib/control/bookings-pro";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import { bookingSourceLabel, type Booking } from "@/types/control/bookings";
import { Inbox } from "lucide-react";
import { setBookingStatus } from "../actions";
import BookingsNotReadyNotice from "../not-ready";
import AvailabilityWarningBadges from "../warning-badges";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function formatAsked(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

function formatWhen(booking: Booking): string | null {
  if (!booking.starts_at) return null;
  const start = new Date(booking.starts_at);
  const date = start.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = start.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

export default async function BookingRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; conflict?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const [{ data: requestRows, error }, { data: contactRows }] =
    await Promise.all([
      supabase
        .from("bookings")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("status", "requested")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("contacts")
        .select("id, first_name, last_name")
        .eq("workspace_id", workspaceId)
        .order("first_name")
        .limit(500),
    ]);

  const pro = await loadBookingsPro(supabase, workspaceId);

  const requests = (requestRows ?? []) as Booking[];
  const contactById = new Map(
    (contactRows ?? []).map((c) => [
      c.id as string,
      contactName(c as { first_name: string; last_name: string | null }),
    ]),
  );

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Inbox size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Booking requests</h1>
        </div>
      </header>

      {error && <BookingsNotReadyNotice />}
      {params.error === "conflict" && params.conflict ? (
        <div className={ui.error}>
          That request cannot be confirmed — its time clashes with{" "}
          {params.conflict}. Open it to pick another time first.
        </div>
      ) : params.error ? (
        <div className={ui.error}>
          Something went wrong updating that request. Please try again.
        </div>
      ) : null}

      {!error && (
        <>
          <p className={ui.summaryLine}>
            <strong>{requests.length}</strong>{" "}
            {requests.length === 1 ? "request" : "requests"} waiting for an
            answer
          </p>

          {requests.length === 0 ? (
            <div className={ui.emptyPlain}>
              <p className={ui.emptyPlainTitle}>No requests waiting.</p>
              <p className={ui.emptyPlainText}>
                New booking requests from your website land here. Confirm one,
                open it to set the date and time, or decline it — the person
                stays on their contact page either way.
              </p>
            </div>
          ) : (
            <div>
              {requests.map((booking) => {
                const contactLabel = booking.contact_id
                  ? (contactById.get(booking.contact_id) ?? null)
                  : null;
                const when = formatWhen(booking);
                return (
                  <div key={booking.id} className={ui.listRow} style={{ alignItems: "flex-start" }}>
                    <div style={{ minWidth: 0 }}>
                      <div className={ui.linkRow} style={{ flexWrap: "wrap" }}>
                        <span className={ui.cellStrong}>{booking.title}</span>
                        {contactLabel && booking.contact_id ? (
                          <Link
                            href={`/control/crm/contacts/${booking.contact_id}`}
                          >
                            {contactLabel}
                          </Link>
                        ) : null}
                      </div>
                      <p className={ui.cardMeta} style={{ marginTop: 5 }}>
                        {booking.service ? `${booking.service} · ` : ""}
                        {bookingSourceLabel(booking.source)} · Asked{" "}
                        {formatAsked(booking.created_at)}
                        {when ? ` · Wants ${when}` : " · No date set yet"}
                      </p>
                      <AvailabilityWarningBadges
                        warnings={warningsForBooking(pro, booking)}
                      />
                      {booking.notes ? (
                        <p
                          className={ui.cardMeta}
                          style={{ marginTop: 3, whiteSpace: "pre-wrap" }}
                        >
                          {booking.notes}
                        </p>
                      ) : null}
                    </div>
                    <div
                      className={ui.linkRow}
                      style={{ flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}
                    >
                      <form action={setBookingStatus}>
                        <input type="hidden" name="id" value={booking.id} />
                        <input type="hidden" name="status" value="confirmed" />
                        <input
                          type="hidden"
                          name="next"
                          value="/control/bookings/requests"
                        />
                        <button
                          type="submit"
                          className={`${ui.btnPrimary} ${ui.btnSmall}`}
                        >
                          Confirm
                        </button>
                      </form>
                      <Link
                        href={`/control/bookings/${booking.id}`}
                        className={ui.btnQuiet}
                      >
                        Schedule
                      </Link>
                      <form action={setBookingStatus}>
                        <input type="hidden" name="id" value={booking.id} />
                        <input type="hidden" name="status" value="cancelled" />
                        <input
                          type="hidden"
                          name="next"
                          value="/control/bookings/requests"
                        />
                        <button type="submit" className={ui.btnQuietDanger}>
                          Decline
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}
