"use client";

import { useState } from "react";
import { contactName } from "@/types/control/crm";
import type { BookingType } from "@/types/control/bookings";
import { createBooking } from "./actions";
import ui from "../ui/ui.module.css";

type ContactOption = {
  id: string;
  first_name: string;
  last_name: string | null;
};

type MemberOption = {
  id: string;
  name: string;
};

/**
 * The "New booking" form, shared by the Calendar and All
 * bookings pages. A booking added by hand is Confirmed unless
 * the owner picks "Requested" — the moment (date + time) is
 * always required here; unscheduled requests only arrive from
 * the website.
 *
 * Bookings Pro: when types exist, picking one fills the length
 * from the type (still editable) and the booking's service
 * becomes the type's name; an assignee can be picked too. The
 * server runs the double-booking guard for the chosen slot.
 * Without the Pro migration the form is exactly the v1 form.
 */
export default function BookingCreateForm({
  contacts,
  next,
  types,
  members,
}: {
  contacts: ContactOption[];
  next: string;
  types?: BookingType[];
  members?: MemberOption[];
}) {
  const activeTypes = (types ?? []).filter((t) => t.is_active);
  const proAvailable = types !== undefined;
  const [typeId, setTypeId] = useState("");
  const [duration, setDuration] = useState(60);
  const selectedType = activeTypes.find((t) => t.id === typeId) ?? null;

  return (
    <section className={ui.plainSection}>
      <h2 className={ui.plainSectionTitle}>New booking</h2>
      <p className={ui.panelHint}>
        Book an appointment by hand — it lands on the calendar straight away.
      </p>
      <form action={createBooking} className={ui.form}>
        <input type="hidden" name="next" value={next} />
        <div className={ui.formRow}>
          <label className={ui.field}>
            <span className={ui.label}>Title *</span>
            <input
              className={ui.input}
              name="title"
              placeholder="Discovery call, Haircut, Site visit..."
              required
            />
          </label>
          {proAvailable ? (
            <label className={ui.field}>
              <span className={ui.label}>Booking type</span>
              <select
                className={ui.select}
                name="booking_type_id"
                value={typeId}
                onChange={(event) => {
                  const nextType =
                    activeTypes.find((t) => t.id === event.target.value) ??
                    null;
                  setTypeId(event.target.value);
                  if (nextType) setDuration(nextType.duration_minutes);
                }}
              >
                <option value="">No type</option>
                {activeTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name} · {type.duration_minutes} min
                    {type.buffer_minutes > 0
                      ? ` · ${type.buffer_minutes} min buffer`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={ui.field}>
            <span className={ui.label}>Service</span>
            <input
              className={ui.input}
              name="service"
              placeholder={
                selectedType
                  ? selectedType.name
                  : "What the appointment is for"
              }
              disabled={selectedType !== null}
            />
            {selectedType ? (
              <span className={ui.cardMeta}>
                Set by the booking type — pick “No type” to write your own.
              </span>
            ) : null}
          </label>
        </div>
        <div className={ui.formRow}>
          <label className={ui.field}>
            <span className={ui.label}>Contact</span>
            <select className={ui.select} name="contact_id" defaultValue="">
              <option value="">No contact</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contactName(contact)}
                </option>
              ))}
            </select>
          </label>
          {proAvailable ? (
            <label className={ui.field}>
              <span className={ui.label}>Assigned to</span>
              <select className={ui.select} name="assigned_to" defaultValue="">
                <option value="">Unassigned</option>
                {(members ?? []).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={ui.field}>
            <span className={ui.label}>Status</span>
            <select className={ui.select} name="status" defaultValue="confirmed">
              <option value="confirmed">Confirmed</option>
              <option value="requested">Requested</option>
            </select>
          </label>
        </div>
        <div className={ui.formRow}>
          <label className={ui.field}>
            <span className={ui.label}>Date *</span>
            <input className={ui.input} type="date" name="date" required />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Time *</span>
            <input className={ui.input} type="time" name="time" required />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Length (minutes)</span>
            <input
              className={ui.input}
              type="number"
              name="duration_minutes"
              value={duration}
              onChange={(event) =>
                setDuration(Number.parseInt(event.target.value, 10) || 60)
              }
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
            rows={2}
            placeholder="Anything the team should know before the appointment"
          />
        </label>
        <div>
          <button type="submit" className={ui.btnPrimary}>
            Add booking
          </button>
        </div>
      </form>
    </section>
  );
}
