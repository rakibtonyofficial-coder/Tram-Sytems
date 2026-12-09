import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { loadBookingsPro } from "@/lib/control/bookings-pro";
import { loadWorkspaceMembers } from "@/lib/control/task-data";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  BOOKING_STATUSES,
  bookingSourceLabel,
  bookingStatusLabel,
  type Booking,
} from "@/types/control/bookings";
import { List } from "lucide-react";
import BookingCreateForm from "../booking-form";
import BookingsNotReadyNotice from "../not-ready";
import BookingStatusPill from "../status-pill";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function formatWhen(booking: Booking): string {
  if (!booking.starts_at) return "Not scheduled yet";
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

export default async function BookingsListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string; conflict?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const statusFilter =
    params.status &&
    (BOOKING_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : null;

  let query = supabase
    .from("bookings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(500);
  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const [{ data: bookingRows, error }, { data: contactRows }] =
    await Promise.all([
      query,
      supabase
        .from("contacts")
        .select("id, first_name, last_name")
        .eq("workspace_id", workspaceId)
        .order("first_name")
        .limit(500),
    ]);

  const pro = await loadBookingsPro(supabase, workspaceId);
  const { members } = pro.available
    ? await loadWorkspaceMembers(supabase, workspaceId)
    : { members: [] };

  const bookings = (bookingRows ?? []) as Booking[];
  const contacts = contactRows ?? [];
  const contactById = new Map(
    contacts.map((c) => [
      c.id as string,
      contactName(c as { first_name: string; last_name: string | null }),
    ]),
  );

  const filterOptions: Array<{ value: string | null; label: string }> = [
    { value: null, label: "All" },
    ...BOOKING_STATUSES.map((status) => ({
      value: status as string | null,
      label: bookingStatusLabel(status),
    })),
  ];

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <List size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>All bookings</h1>
        </div>
      </header>

      {error && <BookingsNotReadyNotice />}
      {params.error === "conflict" && params.conflict ? (
        <div className={ui.error}>
          That time clashes with {params.conflict} — nothing was saved. Pick
          another time, or assign the booking to someone else.
        </div>
      ) : params.error ? (
        <div className={ui.error}>
          Something went wrong saving that booking. Please check the fields
          and try again.
        </div>
      ) : null}

      {!error && (
        <>
          <p className={ui.summaryLine}>
            <strong>{bookings.length}</strong>{" "}
            {bookings.length === 1 ? "booking" : "bookings"}
            {statusFilter
              ? ` with status ${bookingStatusLabel(statusFilter)}`
              : " in this workspace"}
          </p>

          <div className={ui.linkRow} style={{ flexWrap: "wrap", margin: "4px 0 14px" }}>
            {filterOptions.map((option) => {
              const active = statusFilter === option.value;
              const href = option.value
                ? `/control/bookings/list?status=${option.value}`
                : "/control/bookings/list";
              return (
                <Link
                  key={option.label}
                  href={href}
                  className={ui.btnQuiet}
                  aria-current={active ? "page" : undefined}
                  style={
                    active
                      ? { background: "rgba(87, 70, 44, 0.09)", color: "var(--tc-text)", fontWeight: 650 }
                      : undefined
                  }
                >
                  {option.label}
                </Link>
              );
            })}
          </div>

          {bookings.length === 0 ? (
            <div className={ui.emptyPlain}>
              <p className={ui.emptyPlainTitle}>No bookings here yet.</p>
              <p className={ui.emptyPlainText}>
                {statusFilter
                  ? "No bookings with this status. Try another filter above."
                  : "Add the first booking with the form below — or wait for a booking request to arrive from your website."}
              </p>
            </div>
          ) : (
            <div className={ui.dbWrap}>
              <table className={ui.dbTable}>
                <colgroup>
                  <col style={{ width: "21%" }} />
                  <col style={{ width: "33%" }} />
                  <col style={{ width: "20%" }} />
                  <col style={{ width: "13%" }} />
                  <col style={{ width: "13%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Booking</th>
                    <th>Contact</th>
                    <th>Status</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((booking) => {
                    const contactLabel = booking.contact_id
                      ? (contactById.get(booking.contact_id) ?? null)
                      : null;
                    return (
                      <tr key={booking.id}>
                        <td>{formatWhen(booking)}</td>
                        <td>
                          <Link
                            href={`/control/bookings/${booking.id}`}
                            className={ui.cellStrong}
                            style={{ textDecoration: "none" }}
                          >
                            {booking.title}
                          </Link>
                          {booking.service ? (
                            <div className={ui.cellMuted}>{booking.service}</div>
                          ) : null}
                        </td>
                        <td>
                          {contactLabel && booking.contact_id ? (
                            <Link
                              href={`/control/crm/contacts/${booking.contact_id}`}
                            >
                              {contactLabel}
                            </Link>
                          ) : (
                            <span className={ui.cellMuted}>No contact</span>
                          )}
                        </td>
                        <td>
                          <BookingStatusPill status={booking.status} />
                        </td>
                        <td>{bookingSourceLabel(booking.source)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <BookingCreateForm
            contacts={contacts}
            next="/control/bookings/list"
            types={pro.available ? pro.types : undefined}
            members={members}
          />
        </>
      )}
    </main>
  );
}
