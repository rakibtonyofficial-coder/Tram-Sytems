import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  loadBookingsPro,
  warningsForBooking,
} from "@/lib/control/bookings-pro";
import { loadWorkspaceMembers } from "@/lib/control/task-data";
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
  Tag,
  User,
  UserCheck,
} from "lucide-react";
import {
  deleteBooking,
  rescheduleBooking,
  setBookingStatus,
  updateBooking,
} from "../actions";
import BookingsNotReadyNotice from "../not-ready";
import BookingStatusPill from "../status-pill";
import AvailabilityWarningBadges from "../warning-badges";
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
  searchParams: Promise<{ error?: string; conflict?: string }>;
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

  // Bookings Pro: types, members and this booking's
  // availability warnings. Pre-migration this is the
  // not-available shape and the page renders exactly as v1.
  const pro = await loadBookingsPro(supabase, workspaceId);
  const { members, nameById } = pro.available
    ? await loadWorkspaceMembers(supabase, workspaceId)
    : { members: [], nameById: new Map<string, string>() };
  const warnings = warningsForBooking(pro, booking);
  const typeLabel = booking.booking_type_id
    ? (pro.typesById.get(booking.booking_type_id)?.name ?? null)
    : null;
  const assigneeLabel = booking.assigned_to
    ? (nameById.get(booking.assigned_to) ?? null)
    : null;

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

        {query.error === "conflict" && query.conflict ? (
          <div className={ui.error}>
            That time clashes with {query.conflict} — nothing was saved. Pick
            another time, or assign the booking to someone else.
          </div>
        ) : query.error ? (
          <div className={ui.error}>
            Something went wrong saving that change. Please check the fields
            and try again.
          </div>
        ) : null}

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
              {formatWhen(booking)}{" "}
              <AvailabilityWarningBadges warnings={warnings} />
            </span>
          </div>
          {pro.available && (
            <div className={ui.propRow}>
              <span className={ui.propLabel}>
                <Tag size={15} aria-hidden /> Type
              </span>
              {typeLabel ? (
                <span className={ui.propValue}>{typeLabel}</span>
              ) : (
                <span className={ui.propMuted}>Empty</span>
              )}
            </div>
          )}
          {pro.available && (
            <div className={ui.propRow}>
              <span className={ui.propLabel}>
                <UserCheck size={15} aria-hidden /> Assigned to
              </span>
              {assigneeLabel ? (
                <span className={ui.propValue}>{assigneeLabel}</span>
              ) : (
                <span className={ui.propMuted}>Unassigned</span>
              )}
            </div>
          )}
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
            {pro.available && (
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Booking type</span>
                  <select
                    className={ui.select}
                    name="booking_type_id"
                    defaultValue={booking.booking_type_id ?? ""}
                  >
                    <option value="">No type</option>
                    {pro.types
                      .filter(
                        (type) =>
                          type.is_active ||
                          type.id === booking.booking_type_id,
                      )
                      .map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name} · {type.duration_minutes} min
                          {!type.is_active ? " (inactive)" : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Assigned to</span>
                  <select
                    className={ui.select}
                    name="assigned_to"
                    defaultValue={booking.assigned_to ?? ""}
                  >
                    <option value="">Unassigned</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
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

        {isOpen && (
          <section className={ui.docSection}>
            <h2 className={ui.docSectionTitle}>Reschedule</h2>
            <p className={ui.docSectionHint}>
              Move this booking to a new moment. The new time is checked
              against the assignee&apos;s other bookings first — if it
              clashes, nothing is saved and the clash is named above.
            </p>
            <form action={rescheduleBooking} className={ui.form}>
              <input type="hidden" name="id" value={booking.id} />
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Date *</span>
                  <input
                    className={ui.input}
                    type="date"
                    name="date"
                    required
                    defaultValue={
                      booking.starts_at ? toDateValue(booking.starts_at) : ""
                    }
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Time *</span>
                  <input
                    className={ui.input}
                    type="time"
                    name="time"
                    required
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
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Move booking
                </button>
              </div>
            </form>
          </section>
        )}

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
