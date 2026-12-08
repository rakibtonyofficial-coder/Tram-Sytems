"use client";

import { Fragment, useState, type FormEvent, type ReactNode } from "react";
import {
  groupFormFieldRows,
  isDisplayOnlyField,
  publicSubmitLabel,
  type FormField,
  type PublicForm,
  type PublicFormData,
} from "@/types/control/forms";
import { submitPublicForm } from "./actions";
import styles from "./page.module.css";

/**
 * One field of a public form, rendered for real: every field type
 * the builder offers, with placeholder / help text / half-width
 * handled by the caller. Display-only types (heading, paragraph)
 * render content and collect nothing.
 */
function FieldView({ field }: { field: FormField }) {
  if (field.type === "heading") {
    return <h3 className={styles.formHeading}>{field.label}</h3>;
  }
  if (field.type === "paragraph") {
    return <p className={styles.formParagraph}>{field.label}</p>;
  }

  if (field.type === "checkbox") {
    return (
      <div>
        <label className={styles.choice}>
          <input type="checkbox" name={field.key} value="true" />
          <span>
            {field.label}
            {field.required ? " *" : ""}
          </span>
        </label>
        {field.helpText ? (
          <small className={styles.helpText}>{field.helpText}</small>
        ) : null}
      </div>
    );
  }

  if (field.type === "radio" || field.type === "checkboxes") {
    return (
      <div className={styles.field} role="group" aria-label={field.label}>
        <span>
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <div className={styles.choiceList}>
          {(field.options ?? []).map((option) => (
            <label key={option} className={styles.choice}>
              <input
                type={field.type === "radio" ? "radio" : "checkbox"}
                name={field.key}
                value={option}
                required={field.type === "radio" ? field.required : undefined}
              />
              <span>{option}</span>
            </label>
          ))}
        </div>
        {field.helpText ? (
          <small className={styles.helpText}>{field.helpText}</small>
        ) : null}
      </div>
    );
  }

  let control: ReactNode;
  if (field.type === "textarea") {
    control = (
      <textarea
        name={field.key}
        required={field.required}
        className={styles.textarea}
        rows={4}
        placeholder={field.placeholder || undefined}
      />
    );
  } else if (field.type === "select") {
    control = (
      <select
        name={field.key}
        required={field.required}
        className={styles.input}
        defaultValue=""
      >
        <option value="" disabled>
          {field.placeholder || "Choose…"}
        </option>
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <input
        name={field.key}
        type={
          field.type === "email"
            ? "email"
            : field.type === "number"
              ? "number"
              : field.type === "phone"
                ? "tel"
                : field.type === "date"
                  ? "date"
                  : field.type === "url"
                    ? "url"
                    : "text"
        }
        required={field.required}
        className={styles.input}
        placeholder={field.placeholder || undefined}
      />
    );
  }

  return (
    <label className={styles.field}>
      <span>
        {field.label}
        {field.required ? " *" : ""}
      </span>
      {control}
      {field.helpText ? (
        <small className={styles.helpText}>{field.helpText}</small>
      ) : null}
    </label>
  );
}

export default function PublicFormFields({ form }: { form: PublicForm }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData(event.currentTarget);

    // Native `required` cannot express the choice-group rules, so
    // the two checkbox types are checked here: a required
    // checkboxes field needs at least one tick, a required consent
    // checkbox must be ticked.
    for (const field of form.fields) {
      if (!field.required || isDisplayOnlyField(field)) continue;
      if (
        field.type === "checkboxes" &&
        formData.getAll(field.key).length === 0
      ) {
        setError(`Please answer “${field.label}”.`);
        setSubmitting(false);
        return;
      }
      if (field.type === "checkbox" && formData.get(field.key) !== "true") {
        setError(`Please tick “${field.label}”.`);
        setSubmitting(false);
        return;
      }
    }

    // Submission keys stay the field keys. Display-only fields
    // store nothing; checkboxes store the picked options as an
    // array; the consent checkbox stores a boolean.
    const data: PublicFormData = {};
    for (const field of form.fields) {
      if (isDisplayOnlyField(field)) continue;
      if (field.type === "checkboxes") {
        data[field.key] = formData
          .getAll(field.key)
          .map((value) => String(value));
      } else if (field.type === "checkbox") {
        data[field.key] = formData.get(field.key) === "true";
      } else {
        const value = formData.get(field.key);
        data[field.key] = typeof value === "string" ? value.trim() : "";
      }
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
      {groupFormFieldRows(form.fields).map((row) => {
        const paired = row.length > 1 || row[0].width === "half";
        if (!paired) {
          return (
            <Fragment key={row[0].key}>
              <FieldView field={row[0]} />
            </Fragment>
          );
        }
        return (
          <div key={row.map((field) => field.key).join("|")} className={styles.row}>
            {row.map((field) => (
              <div key={field.key} className={styles.cell}>
                <FieldView field={field} />
              </div>
            ))}
          </div>
        );
      })}

      {error && <p className={styles.error}>{error}</p>}

      <button type="submit" className={styles.formButton} disabled={submitting}>
        {submitting ? "Sending…" : publicSubmitLabel(form)}
      </button>
    </form>
  );
}
