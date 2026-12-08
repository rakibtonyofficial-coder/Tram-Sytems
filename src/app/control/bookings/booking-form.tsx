import { contactName } from "@/types/control/crm";
import { createBooking } from "./actions";
import ui from "../ui/ui.module.css";

type ContactOption = {
  id: string;
  first_name: string;
  last_name: string | null;
};

/**
 * The "New booking" form, shared by the Calendar and All
 * bookings pages. A booking added by hand is Confirmed unless
 * the owner picks "Requested" — the moment (date + time) is
 * always required here; unscheduled requests only arrive from
 * the website.
 */
export default function BookingCreateForm({
  contacts,
  next,
}: {
  contacts: ContactOption[];
  next: string;
}) {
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
          <label className={ui.field}>
            <span className={ui.label}>Service</span>
            <input
              className={ui.input}
              name="service"
              placeholder="What the appointment is for"
            />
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
              defaultValue={60}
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
