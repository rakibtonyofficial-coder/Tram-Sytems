import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { loadBookingsPro } from "@/lib/control/bookings-pro";
import { loadWorkspaceMembers } from "@/lib/control/task-data";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import type { Booking } from "@/types/control/bookings";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import BookingCreateForm from "./booking-form";
import BookingsNotReadyNotice from "./not-ready";
import BookingStatusPill from "./status-pill";
import styles from "./bookings.module.css";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthParam(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}`;
}

function parseMonth(raw: string | undefined): Date {
  const now = new Date();
  if (!raw || !/^\d{4}-\d{2}$/.test(raw)) {
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  const [year, month] = raw.split("-").map(Number);
  if (!year || !month || month < 1 || month > 12) {
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return new Date(year, month - 1, 1);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function BookingsCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; error?: string; conflict?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const monthStart = parseMonth(params.month);
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  // Monday of the week containing the 1st, then 6 full weeks.
  const firstWeekdayOffset = (monthStart.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - firstWeekdayOffset);
  const gridEnd = new Date(gridStart.getTime() + 42 * DAY_MS);
  const today = new Date();
  const todayKey = dayKey(today);

  const [
    { data: bookingRows, error },
    { data: requestRows },
    { data: contactRows },
  ] = await Promise.all([
    supabase
      .from("bookings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .gte("starts_at", gridStart.toISOString())
      .lt("starts_at", gridEnd.toISOString())
      .neq("status", "cancelled")
      .order("starts_at", { ascending: true })
      .limit(500),
    supabase
      .from("bookings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .is("starts_at", null)
      .eq("status", "requested")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .order("first_name")
      .limit(500),
  ]);

  // Bookings Pro data for the create form (types + assignees).
  // Until the Pro migration runs this is the not-available
  // shape and the form renders exactly as v1.
  const pro = await loadBookingsPro(supabase, workspaceId);
  const { members } = pro.available
    ? await loadWorkspaceMembers(supabase, workspaceId)
    : { members: [] };

  const bookings = (bookingRows ?? []) as Booking[];
  const requests = (requestRows ?? []) as Booking[];
  const contacts = contactRows ?? [];
  const contactById = new Map(
    contacts.map((c) => [
      c.id as string,
      contactName(c as { first_name: string; last_name: string | null }),
    ]),
  );

  const byDay = new Map<string, Booking[]>();
  for (const booking of bookings) {
    if (!booking.starts_at) continue;
    const key = dayKey(new Date(booking.starts_at));
    const list = byDay.get(key) ?? [];
    list.push(booking);
    byDay.set(key, list);
  }

  const inMonthCount = bookings.filter((booking) => {
    if (!booking.starts_at) return false;
    const d = new Date(booking.starts_at);
    return d.getFullYear() === year && d.getMonth() === month;
  }).length;

  const monthLabel = monthStart.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const prevMonth = monthParam(new Date(year, month - 1, 1));
  const nextMonth = monthParam(new Date(year, month + 1, 1));
  const isCurrentMonth =
    today.getFullYear() === year && today.getMonth() === month;

  const days: Date[] = [];
  for (let i = 0; i < 42; i += 1) {
    days.push(new Date(gridStart.getTime() + i * DAY_MS));
  }

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <CalendarDays size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Bookings</h1>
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
            <strong>{inMonthCount}</strong>{" "}
            {inMonthCount === 1 ? "booking" : "bookings"} in {monthLabel} ·{" "}
            <strong>{requests.length}</strong>{" "}
            {requests.length === 1 ? "request" : "requests"} waiting to be
            scheduled
          </p>

          <div className={styles.calBar}>
            <span className={styles.calMonth}>{monthLabel}</span>
            <Link
              href={`/control/bookings?month=${prevMonth}`}
              className={ui.btnQuiet}
            >
              <ChevronLeft size={15} aria-hidden /> Previous
            </Link>
            {!isCurrentMonth && (
              <Link href="/control/bookings" className={ui.btnQuiet}>
                Today
              </Link>
            )}
            <Link
              href={`/control/bookings?month=${nextMonth}`}
              className={ui.btnQuiet}
            >
              Next <ChevronRight size={15} aria-hidden />
            </Link>
          </div>

          <div className={styles.calWrap}>
            <div className={styles.calHead}>
              {WEEKDAYS.map((day) => (
                <div key={day} className={styles.calHeadCell}>
                  {day}
                </div>
              ))}
            </div>
            <div className={styles.calGrid}>
              {days.map((day) => {
                const key = dayKey(day);
                const dayBookings = byDay.get(key) ?? [];
                const outside = day.getMonth() !== month;
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    className={`${styles.calCell} ${outside ? styles.calCellOutside : ""}`}
                  >
                    <span
                      className={`${styles.calDayNum} ${isToday ? styles.calDayToday : ""}`}
                    >
                      {day.getDate()}
                    </span>
                    {dayBookings.slice(0, 3).map((booking) => (
                      <Link
                        key={booking.id}
                        href={`/control/bookings/${booking.id}`}
                        className={styles.calItem}
                        title={booking.title}
                      >
                        <span className={styles.calItemTime}>
                          {formatTime(booking.starts_at as string)}
                        </span>
                        {booking.title}
                      </Link>
                    ))}
                    {dayBookings.length > 3 && (
                      <span className={styles.calMore}>
                        +{dayBookings.length - 3} more
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {requests.length > 0 && (
            <section className={ui.plainSection}>
              <h2 className={ui.plainSectionTitle}>Requests to schedule</h2>
              <p className={ui.panelHint}>
                These bookings have no date and time yet. Open one to set the
                moment and confirm it.
              </p>
              <div>
                {requests.map((booking) => {
                  const contactLabel = booking.contact_id
                    ? (contactById.get(booking.contact_id) ?? null)
                    : null;
                  return (
                    <div key={booking.id} className={ui.listRow}>
                      <div style={{ minWidth: 0 }}>
                        <div className={ui.linkRow} style={{ flexWrap: "wrap" }}>
                          <BookingStatusPill status={booking.status} />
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
                          Asked{" "}
                          {new Date(booking.created_at).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric" },
                          )}
                          {booking.notes
                            ? ` · ${booking.notes.split("\n")[0]}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={`/control/bookings/${booking.id}`}
                        className={`${ui.btnPrimary} ${ui.btnSmall}`}
                        style={{ flexShrink: 0 }}
                      >
                        Schedule
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <BookingCreateForm
            contacts={contacts}
            next="/control/bookings"
            types={pro.available ? pro.types : undefined}
            members={members}
          />
        </>
      )}
    </main>
  );
}
