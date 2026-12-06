"use client";

import { useState } from "react";
import {
  FORM_FIELD_TYPES,
  slugifyFieldKey,
  type FormField,
  type FormFieldType,
} from "@/types/control/forms";
import styles from "../../crm/crm.module.css";

function uniqueKey(label: string, fields: FormField[]): string {
  const base = slugifyFieldKey(label);
  const used = new Set(fields.map((field) => field.key));
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

export default function FieldBuilder({
  initialFields,
}: {
  initialFields: FormField[];
}) {
  const [fields, setFields] = useState<FormField[]>(initialFields);
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState<FormFieldType>("text");
  const [newRequired, setNewRequired] = useState(false);
  const [newOptions, setNewOptions] = useState("");

  function addField() {
    const label = newLabel.trim();
    if (!label) return;
    const field: FormField = {
      key: uniqueKey(label, fields),
      label,
      type: newType,
      required: newRequired,
    };
    if (newType === "select") {
      field.options = newOptions
        .split(",")
        .map((option) => option.trim())
        .filter(Boolean);
    }
    setFields((current) => [...current, field]);
    setNewLabel("");
    setNewType("text");
    setNewRequired(false);
    setNewOptions("");
  }

  function updateField(index: number, patch: Partial<FormField>) {
    setFields((current) =>
      current.map((field, i) => {
        if (i !== index) return field;
        const next = { ...field, ...patch };
        if (patch.label !== undefined) {
          // Re-derive the key from the label, keeping it unique.
          const others = current.filter((_, j) => j !== index);
          next.key = uniqueKey(patch.label, others);
        }
        return next;
      })
    );
  }

  function removeField(index: number) {
    setFields((current) => current.filter((_, i) => i !== index));
  }

  function moveField(index: number, direction: -1 | 1) {
    setFields((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  return (
    <div>
      <input type="hidden" name="fields_json" value={JSON.stringify(fields)} />

      {fields.length === 0 ? (
        <p className={styles.muted}>
          No fields yet. Add the first field below — name, email and phone fields are what turn a submission into a CRM contact.
        </p>
      ) : (
        <div className={styles.timeline}>
          {fields.map((field, index) => (
            <div key={`${field.key}-${index}`} className={styles.timelineItem}>
              <div className={styles.toolbar} style={{ marginBottom: 6 }}>
                <input
                  className={styles.input}
                  value={field.label}
                  onChange={(event) => updateField(index, { label: event.target.value })}
                  aria-label="Field label"
                  style={{ flex: "1 1 160px" }}
                />
                <select
                  className={styles.select}
                  value={field.type}
                  onChange={(event) =>
                    updateField(index, { type: event.target.value as FormFieldType })
                  }
                  aria-label="Field type"
                >
                  {FORM_FIELD_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
                <label className={styles.muted} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(event) =>
                      updateField(index, { required: event.target.checked })
                    }
                  />
                  Required
                </label>
                <button
                  type="button"
                  className={styles.buttonSecondary}
                  onClick={() => moveField(index, -1)}
                  disabled={index === 0}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={styles.buttonSecondary}
                  onClick={() => moveField(index, 1)}
                  disabled={index === fields.length - 1}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={styles.buttonSecondary}
                  onClick={() => removeField(index)}
                >
                  Remove
                </button>
              </div>
              {field.type === "select" && (
                <input
                  className={styles.input}
                  value={(field.options ?? []).join(", ")}
                  onChange={(event) =>
                    updateField(index, {
                      options: event.target.value
                        .split(",")
                        .map((option) => option.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Dropdown options, comma separated"
                  style={{ width: "100%", marginBottom: 6 }}
                />
              )}
              <span>
                key: {field.key} · {field.type}
                {field.required ? " · required" : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className={styles.toolbar} style={{ marginTop: 14 }}>
        <input
          className={styles.input}
          value={newLabel}
          onChange={(event) => setNewLabel(event.target.value)}
          placeholder="New field label, e.g. Company name"
          style={{ flex: "1 1 180px" }}
        />
        <select
          className={styles.select}
          value={newType}
          onChange={(event) => setNewType(event.target.value as FormFieldType)}
          aria-label="New field type"
        >
          {FORM_FIELD_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <label className={styles.muted} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={newRequired}
            onChange={(event) => setNewRequired(event.target.checked)}
          />
          Required
        </label>
        <button type="button" className={styles.button} onClick={addField}>
          Add field
        </button>
      </div>
      {newType === "select" && (
        <input
          className={styles.input}
          value={newOptions}
          onChange={(event) => setNewOptions(event.target.value)}
          placeholder="Dropdown options, comma separated"
          style={{ width: "100%" }}
        />
      )}
    </div>
  );
}
