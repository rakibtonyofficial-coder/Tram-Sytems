"use client";

import { useState, type FormEvent } from "react";
import { propText, type PageSection } from "@/types/control/pages";
import { submitPageLead } from "./actions";
import styles from "./page.module.css";

/**
 * Native lead_form block: submits straight into the CRM as a
 * lead via the submit_page_lead RPC. Settings (mode, phone /
 * service toggles, options) come from the section's stored
 * props — the same props the RPC re-reads server-side.
 */
export default function LeadFormFields({
  pageId,
  section,
}: {
  pageId: string;
  section: PageSection;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const props = section.props;
  const mode = propText(props, "mode") === "booking" ? "booking" : "lead";
  const buttonLabel =
    propText(props, "button_label") ||
    (mode === "booking" ? "Request my call" : "Send request");
  const collectPhone = props.collect_phone === true;
  const serviceOptions =
    props.collect_service === true
      ? propText(props, "service_options")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      : [];
  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const read = (key: string) => {
      const value = formData.get(key);
      return typeof value === "string" ? value.trim() : "";
    };

    const result = await submitPageLead(pageId, section.id, {
      name: read("name"),
      email: read("email"),
      phone: read("phone"),
      service: read("service"),
      preferred_date: read("preferred_date"),
      preferred_time: read("preferred_time"),
      message: read("message"),
      website: read("website"),
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? "Something went wrong. Please try again.");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className={styles.success}>
        <h2>Request received</h2>
        <p>
          {mode === "booking"
            ? "Thanks — your booking request is in. We will confirm your time shortly."
            : "Request received — we'll get back to you shortly."}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <label className={styles.field}>
        <span>Your name *</span>
        <input name="name" type="text" required className={styles.input} />
      </label>

      <label className={styles.field}>
        <span>Email *</span>
        <input name="email" type="email" required className={styles.input} />
      </label>

      {collectPhone && (
        <label className={styles.field}>
          <span>Phone</span>
          <input name="phone" type="tel" className={styles.input} />
        </label>
      )}

      {serviceOptions.length > 0 && (
        <label className={styles.field}>
          <span>What are you interested in?</span>
          <select name="service" className={styles.input} defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {serviceOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      )}

      {mode === "booking" && (
        <>
          <label className={styles.field}>
            <span>Preferred date *</span>
            <input
              name="preferred_date"
              type="date"
              required
              min={today}
              className={styles.input}
            />
          </label>
          <label className={styles.field}>
            <span>Preferred time</span>
            <input name="preferred_time" type="time" className={styles.input} />
          </label>
        </>
      )}

      <label className={styles.field}>
        <span>Anything we should know?</span>
        <textarea name="message" rows={4} className={styles.textarea} />
      </label>

      {/* Honeypot: hidden from people, tempting to bots. */}
      <div className={styles.honeypot} aria-hidden="true">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <button type="submit" className={styles.formButton} disabled={submitting}>
        {submitting ? "Sending…" : buttonLabel}
      </button>
    </form>
  );
}
