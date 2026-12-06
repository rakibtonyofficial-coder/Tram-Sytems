"use client";

import { useState } from "react";
import {
  FORM_FIELD_TYPES,
  slugifyFieldKey,
  type FormField,
  type FormFieldType,
} from "@/types/control/forms";
import ui from "../../ui/ui.module.css";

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
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <input type="hidden" name="fields_json" value={JSON.stringify(fields)} />

      {fields.length === 0 ? (
        <p className={ui.cellMuted} style={{ margin: 0 }}>
          No fields yet. Add the first field below — name, email and phone fields are what turn a submission into a CRM contact.
        </p>
      ) : (
        fields.map((field, index) => (
          <div key={`${field.key}-${index}`} className={ui.card}>
            <div className={ui.toolbar} style={{ marginBottom: 8 }}>
              <input
                className={ui.input}
                value={field.label}
                onChange={(event) => updateField(index, { label: event.target.value })}
                aria-label="Field label"
                style={{ flex: "1 1 160px" }}
              />
              <select
                className={ui.select}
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
              <label className={ui.checkbox}>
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
                className={`${ui.btnGhost} ${ui.btnSmall}`}
                onClick={() => moveField(index, -1)}
                disabled={index === 0}
              >
                ↑
              </button>
              <button
                type="button"
                className={`${ui.btnGhost} ${ui.btnSmall}`}
                onClick={() => moveField(index, 1)}
                disabled={index === fields.length - 1}
              >
                ↓
              </button>
              <button
                type="button"
                className={`${ui.btnDanger} ${ui.btnSmall}`}
                onClick={() => removeField(index)}
              >
                Remove
              </button>
            </div>
            {field.type === "select" && (
              <input
                className={ui.input}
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
                style={{ width: "100%", marginBottom: 8 }}
              />
            )}
            <span className={`${ui.cellMuted} ${ui.mono}`}>
              key: {field.key} · {field.type}
              {field.required ? " · required" : ""}
            </span>
          </div>
        ))
      )}

      <div className={ui.toolbar} style={{ marginTop: 4 }}>
        <input
          className={ui.input}
          value={newLabel}
          onChange={(event) => setNewLabel(event.target.value)}
          placeholder="New field label, e.g. Company name"
          style={{ flex: "1 1 180px" }}
        />
        <select
          className={ui.select}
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
        <label className={ui.checkbox}>
          <input
            type="checkbox"
            checked={newRequired}
            onChange={(event) => setNewRequired(event.target.checked)}
          />
          Required
        </label>
        <button type="button" className={ui.btnPrimary} onClick={addField}>
          Add field
        </button>
      </div>
      {newType === "select" && (
        <input
          className={ui.input}
          value={newOptions}
          onChange={(event) => setNewOptions(event.target.value)}
          placeholder="Dropdown options, comma separated"
          style={{ width: "100%" }}
        />
      )}
    </div>
  );
}
