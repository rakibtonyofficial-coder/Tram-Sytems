"use client";

import { useEffect, useState } from "react";
import type { TaskCustomFieldValue, TaskCustomFieldValues } from "@/types/control/task-view";
import { getTaskFieldConfigInline } from "../tasks/inline-actions";
import type { TaskPatch } from "@/types/control/task-view";
import styles from "./task-list.module.css";

export default function TaskCustomFields({
  taskId,
  taskTypeId,
  values,
  applyPatch,
}: {
  taskId: string;
  taskTypeId: string | null;
  values: TaskCustomFieldValues;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
}) {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getTaskFieldConfigInline>> | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void getTaskFieldConfigInline().then((result) => {
      if (active) setConfig(result);
    });
    return () => {
      active = false;
    };
  }, []);

  async function saveValue(fieldId: string, value: TaskCustomFieldValue) {
    await applyPatch(taskId, {
      custom_field_values: { ...values, [fieldId]: value },
    });
  }

  if (!config) {
    return <p className={styles.muted}>Loading task fields…</p>;
  }
  if (!config.ok) {
    return <p className={styles.muted}>Apply the task fields migration to use custom task types and fields.</p>;
  }
  const visibleFields = config.customFields.filter(
    (field) => !field.taskTypeId || field.taskTypeId === taskTypeId
  );

  return (
    <section aria-label="Task type and custom fields" style={{ margin: "16px 0" }}>
      <p className={styles.modalSectionLabel}>Task type &amp; custom fields</p>
      <label style={{ display: "grid", gap: 6, maxWidth: 360 }}>
        <span className={styles.railLabel}>Task type</span>
        <select
          className={styles.railBtn}
          value={taskTypeId ?? ""}
          onChange={(event) =>
            void applyPatch(taskId, { task_type_id: event.target.value || null })
          }
        >
          <option value="">No type</option>
          {config.taskTypes.map((type) => (
            <option key={type.id} value={type.id}>{type.name}</option>
          ))}
        </select>
      </label>

      {visibleFields.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginTop: 12 }}>
          {visibleFields.map((field) => {
            const value = values[field.id];
            return (
              <label key={field.id} style={{ display: "grid", gap: 6 }}>
                <span className={styles.railLabel}>{field.name}</span>
                {field.fieldType === "checkbox" ? (
                  <input
                    type="checkbox"
                    checked={value === true}
                    onChange={(event) => void saveValue(field.id, event.target.checked)}
                  />
                ) : field.fieldType === "dropdown" ? (
                  <select
                    className={styles.railBtn}
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => void saveValue(field.id, event.target.value || null)}
                  >
                    <option value="">Choose…</option>
                    {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : (
                  <input
                    className={styles.modalAddInput}
                    type={field.fieldType === "number" ? "number" : field.fieldType === "date" ? "date" : "text"}
                    value={drafts[field.id] ?? (value == null ? "" : String(value))}
                    onChange={(event) => setDrafts((current) => ({ ...current, [field.id]: event.target.value }))}
                    onBlur={() => {
                      const raw = drafts[field.id] ?? "";
                      const nextValue = raw === ""
                        ? null
                        : field.fieldType === "number"
                          ? Number(raw)
                          : raw;
                      if (nextValue !== value) void saveValue(field.id, nextValue);
                    }}
                    placeholder="Add a value"
                  />
                )}
              </label>
            );
          })}
        </div>
      )}
      {visibleFields.length === 0 && (
        <p className={styles.muted}>
          {config.customFields.length === 0
            ? "Add fields in Tasks → Fields to capture project-specific details."
            : "Choose a task type to show its custom fields."}
        </p>
      )}
    </section>
  );
}
