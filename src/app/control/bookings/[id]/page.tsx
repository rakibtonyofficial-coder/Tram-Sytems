import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { contactName } from "@/types/control/crm";
import {
  bookingSourceLabel,
  type Booking,
} from "@/types/control/bookings";
import {
  ArrowLeft,
  CalendarDays,
  CircleDot,
  Clock,
  Compass,
  User,
} from "lucide-react";
import { deleteBooking, setBookingStatus, updateBooking } from "../actions";
import BookingsNotReadyNotice from "../not-ready";
import BookingStatusPill from "../status-pill";
import SoonBadge from "../../ui/soon-badge";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

function pad(value: number): string {
  return `${value}`.padStart(2, "0");
}

function toDateValue(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toTimeValue(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatWhen(booking: Booking): string {
  if (!booking.starts_at) return "Not scheduled yet";
  const start = new Date(booking.starts_at);
  const date = start.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const time = start.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (!booking.ends_at) return `${date} · ${time}`;
  const end = new Date(booking.ends_at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} · ${time} – ${end}`;
}

function durationMinutes(booking: Booking): number {
  if (!booking.starts_at || !booking.ends_at) return 60;
  const diff = Math.round(
    (new Date(booking.ends_at).getTime() -
      new Date(booking.starts_at).getTime()) /
      60000,
  );
  return diff > 0 ? diff : 60;
}

function StatusAction({
  booking,
  status,
  label,
  className,
}: {
  booking: Booking;
  status: string;
  label: string;
  className: string;
}) {
  return (
    <form action={setBookingStatus}>
      <input type="hidden" name="id" value={booking.id} />
      <input type="hidden" name="status" value={status} />
      <input
        type="hidden"
        name="next"
        value={`/control/bookings/${booking.id}`}
      />
      <button type="submit" className={className}>
        {label}
      </button>
    </form>
  );
}

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const { id } = await params;
  const query = await searchParams;
  const workspaceId = context.workspace.id;

  const { data: bookingRow, error } = await supabase
    .from("bookings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return (
      <main className={ui.page}>
        <div className={ui.docWrap}>
          <Link href="/control/bookings/list" className={ui.docBack}>
            <ArrowLeft size={14} aria-hidden /> All bookings
          </Link>
          <BookingsNotReadyNotice />
        </div>
      </main>
    );
  }
  if (!bookingRow) {
    notFound();
  }

  const booking = bookingRow as Booking;

  const [{ data: contactRows }, contactResult] = await Promise.all([
    supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .order("first_name")
      .limit(500),
    booking.contact_id
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .eq("workspace_id", workspaceId)
          .eq("id", booking.contact_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const contacts = contactRows ?? [];
  const contactLabel = contactResult.data
    ? contactName(
        contactResult.data as { first_name: string; last_name: string | null },
      )
    : null;

  const isOpen = booking.status === "requested" || booking.status === "confirmed";

  return (
    <main className={ui.page}>
      <div className={ui.docWrap}>
        <Link href="/control/bookings/list" className={ui.docBack}>
          <ArrowLeft size={14} aria-hidden /> All bookings
        </Link>

        <div className={ui.docIconSlot}>
          <CalendarDays size={30} strokeWidth={1.6} />
        </div>
        <h1 className={ui.docTitle}>{booking.title}</h1>
        <p className={ui.docSubtitle}>
          {booking.service ? `${booking.service} · ` : ""}
          {bookingSourceLabel(booking.source)}
        </p>

        {query.error && (
          <div className={ui.error}>
            Something went wrong saving that change. Please check the fields
            and try again.
          </div>
        )}

        <div className={ui.docActions}>
          {booking.status === "requested" && (
            <StatusAction
              booking={booking}
              status="confirmed"
              label="Confirm booking"
              className={ui.btnPrimary}
            />
          )}
          {isOpen && (
            <StatusAction
              booking={booking}
              status="done"
              label="Mark done"
              className={ui.btnQuiet}
            />
          )}
          {booking.status === "confirmed" && (
            <StatusAction
              booking={booking}
              status="no_show"
              label="No-show"
              className={ui.btnQuiet}
            />
          )}
          {isOpen && (
            <StatusAction
              booking={booking}
              status="cancelled"
              label="Cancel booking"
              className={ui.btnQuietDanger}
            />
          )}
        </div>

        <div className={ui.propList}>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CircleDot size={15} aria-hidden /> Status
            </span>
            <span className={ui.propValue}>
              <BookingStatusPill status={booking.status} />
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Clock size={15} aria-hidden /> When
            </span>
            <span className={booking.starts_at ? ui.propValue : ui.propMuted}>
              {formatWhen(booking)}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <User size={15} aria-hidden /> Contact
            </span>
            {contactLabel && booking.contact_id ? (
              <span className={ui.propValue}>
                <Link href={`/control/crm/contacts/${booking.contact_id}`}>
                  {contactLabel}
                </Link>
              </span>
            ) : (
              <span className={ui.propMuted}>Empty</span>
            )}
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <Compass size={15} aria-hidden /> Source
            </span>
            <span className={ui.propValue}>
              {bookingSourceLabel(booking.source)}
            </span>
          </div>
          <div className={ui.propRow}>
            <span className={ui.propLabel}>
              <CalendarDays size={15} aria-hidden /> Booked on
            </span>
            <span className={ui.propValue}>
              {new Date(booking.created_at).toLocaleDateString(undefined, {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          </div>
        </div>

        {booking.source === "website" && booking.notes && (
          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>What the visitor wrote</h2>
            <p className={ui.docSectionHint}>
              Straight from the website form — their service, preferred date
              and time, and message.
            </p>
            <p style={{ whiteSpace: "pre-wrap", margin: 0, fontSize: 15, lineHeight: 1.65 }}>
              {booking.notes}
            </p>
          </section>
        )}

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Details</h2>
          <p className={ui.docSectionHint}>
            Set the date and time here to schedule this booking. Leave them
            empty to keep it unscheduled.
          </p>
          <form action={updateBooking} className={ui.form}>
            <input type="hidden" name="id" value={booking.id} />
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Title *</span>
                <input
                  className={ui.input}
                  name="title"
                  defaultValue={booking.title}
                  required
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Service</span>
                <input
                  className={ui.input}
                  name="service"
                  defaultValue={booking.service ?? ""}
                />
              </label>
            </div>
            <label className={ui.field}>
              <span className={ui.label}>Contact</span>
              <select
                className={ui.select}
                name="contact_id"
                defaultValue={booking.contact_id ?? ""}
              >
                <option value="">No contact</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contactName(
                      contact as {
                        first_name: string;
                        last_name: string | null;
                      },
                    )}
                  </option>
                ))}
              </select>
            </label>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Date</span>
                <input
                  className={ui.input}
                  type="date"
                  name="date"
                  defaultValue={
                    booking.starts_at ? toDateValue(booking.starts_at) : ""
                  }
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Time</span>
                <input
                  className={ui.input}
                  type="time"
                  name="time"
                  defaultValue={
                    booking.starts_at ? toTimeValue(booking.starts_at) : ""
                  }
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Length (minutes)</span>
                <input
                  className={ui.input}
                  type="number"
                  name="duration_minutes"
                  defaultValue={durationMinutes(booking)}
                  min={5}
                  max={1440}
                  step={5}
                />
              </label>
            </div>
            <label className={ui.field}>
              <span className={ui.label}>Notes</span>
              <textarea
                className={ui.textarea}
                name="notes"
                rows={3}
                defaultValue={booking.notes ?? ""}
              />
            </label>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Save changes
              </button>
            </div>
          </form>
        </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>
            Reminders <SoonBadge />
          </h2>
          <p className={ui.docSectionHint}>
            Reminders are not sent yet — they arrive when email is connected.
            For now, this calendar is the reminder.
          </p>
        </section>

        <section className={ui.docSection}>
          <h2 className={ui.docSectionTitle}>Danger zone</h2>
          <p className={ui.docSectionHint}>
            Deleting a booking removes it from the calendar and the lists for
            good. The contact stays untouched.
          </p>
          <form action={deleteBooking}>
            <input type="hidden" name="id" value={booking.id} />
            <button type="submit" className={ui.btnDanger}>
              Delete this booking
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
