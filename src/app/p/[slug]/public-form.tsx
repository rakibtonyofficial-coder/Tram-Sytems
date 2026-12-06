"use client";

import { useState, type FormEvent } from "react";
import type { PublicForm } from "@/types/control/forms";
import { submitPublicForm } from "./actions";
import styles from "./page.module.css";

export default function PublicFormFields({ form }: { form: PublicForm }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const data: Record<string, string> = {};
    for (const field of form.fields) {
      const value = formData.get(field.key);
      data[field.key] = typeof value === "string" ? value.trim() : "";
    }

    const result = await submitPublicForm(form.id, data);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? "Something went wrong. Please try again.");
      return;
    }

    if (result.redirect_url) {
      window.location.href = result.redirect_url;
      return;
    }

    setSuccessMessage(
      result.success_message ?? "Thanks — your response has been received."
    );
  }

  if (successMessage) {
    return (
      <div className={styles.success}>
        <h2>Received</h2>
        <p>{successMessage}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      {form.fields.map((field) => (
        <label key={field.key} className={styles.field}>
          <span>
            {field.label}
            {field.required ? " *" : ""}
          </span>
          {field.type === "textarea" ? (
            <textarea
              name={field.key}
              required={field.required}
              className={styles.textarea}
              rows={4}
            />
          ) : field.type === "select" ? (
            <select name={field.key} required={field.required} className={styles.input} defaultValue="">
              <option value="" disabled>
                Choose…
              </option>
              {(field.options ?? []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={field.key}
              type={
                field.type === "email"
                  ? "email"
                  : field.type === "number"
                    ? "number"
                    : field.type === "phone"
                      ? "tel"
                      : "text"
              }
              required={field.required}
              className={styles.input}
            />
          )}
        </label>
      ))}

      {error && <p className={styles.error}>{error}</p>}

      <button type="submit" className={styles.formButton} disabled={submitting}>
        {submitting ? "Sending…" : "Submit"}
      </button>
    </form>
  );
}
