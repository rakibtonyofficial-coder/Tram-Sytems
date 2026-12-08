"use client";

import { useState } from "react";
import {
  createTaskCustomField,
  createTaskType,
  deleteTaskCustomField,
  deleteTaskType,
} from "./actions";
import ui from "../../ui/ui.module.css";

type TaskType = { id: string; name: string; color: string };
type Field = { id: string; name: string; fieldType: string; taskTypeId: string | null; options: string[] };

export default function TaskFieldsManager({
  taskTypes,
  fields,
  canManage,
}: {
  taskTypes: TaskType[];
  fields: Field[];
  canManage: boolean;
}) {
  const [fieldType, setFieldType] = useState("text");
  const [taskTypeId, setTaskTypeId] = useState("");

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 430px), 1fr))", gap: 18 }}>
      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Task types</h2>
        <p className={ui.panelHint}>Use types such as Bug, Feature, Client request, or Internal work.</p>
        {taskTypes.length > 0 ? (
          <div style={{ display: "grid", gap: 8, margin: "16px 0" }}>
            {taskTypes.map((type) => (
              <div key={type.id} className={ui.listRow} style={{ alignItems: "center" }}>
                <span style={{ width: 10, height: 10, borderRadius: 99, background: type.color }} />
                <span className={ui.grow}>{type.name}</span>
                {canManage && (
                  <form action={deleteTaskType}>
                    <input type="hidden" name="id" value={type.id} />
                    <button type="submit" className={ui.btnGhost} title="Remove type; existing tasks become untyped">Remove</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        ) : <p className={ui.cellMuted}>No task types yet.</p>}
        {canManage && (
          <form action={createTaskType} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
            <input className={ui.input} name="name" maxLength={60} required placeholder="New type name" aria-label="New task type name" />
            <input name="color" type="color" defaultValue="#D92D20" aria-label="Task type color" style={{ height: 42, width: 48, border: "1px solid var(--tc-border)", borderRadius: 9, padding: 3 }} />
            <button type="submit" className={ui.btnPrimary}>Add type</button>
          </form>
        )}
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Custom fields</h2>
        <p className={ui.panelHint}>Add structured information that your tasks need across the workspace.</p>
        {fields.length > 0 ? (
          <div style={{ display: "grid", gap: 8, margin: "16px 0" }}>
            {fields.map((field) => (
              <div key={field.id} className={ui.listRow} style={{ alignItems: "center" }}>
                <span className={ui.grow}>{field.name}</span>
                <span className={ui.cellMuted}>{field.fieldType}{field.taskTypeId ? ` · ${taskTypes.find((type) => type.id === field.taskTypeId)?.name ?? "specific type"}` : " · all types"}{field.options.length ? ` · ${field.options.length} choices` : ""}</span>
                {canManage && (
                  <form action={deleteTaskCustomField}>
                    <input type="hidden" name="id" value={field.id} />
                    <button type="submit" className={ui.btnGhost} title="Remove field definition; stored task values are retained">Remove</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        ) : <p className={ui.cellMuted}>No custom fields yet.</p>}
        {canManage && (
          <form action={createTaskCustomField} style={{ display: "grid", gap: 10, marginTop: 16 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <input className={ui.input} name="name" maxLength={80} required placeholder="Field name (e.g. Client)" aria-label="Custom field name" />
              <select className={ui.select} name="field_type" value={fieldType} onChange={(event) => setFieldType(event.target.value)} aria-label="Custom field type">
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="checkbox">Checkbox</option>
                <option value="dropdown">Dropdown</option>
                <option value="multi_select">Multi-select</option>
                <option value="url">URL</option>
                <option value="email">Email</option>
                <option value="phone">Phone</option>
              </select>
              <select className={ui.select} name="task_type_id" value={taskTypeId} onChange={(event) => setTaskTypeId(event.target.value)} aria-label="Apply field to task type">
                <option value="">All task types</option>
                {taskTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
              </select>
            </div>
            {(fieldType === "dropdown" || fieldType === "multi_select") && (
              <textarea className={ui.textarea} name="options" required placeholder={"One choice per line\nNew\nIn progress\nApproved"} aria-label="Dropdown choices" />
            )}
            <div><button type="submit" className={ui.btnPrimary}>Add field</button></div>
          </form>
        )}
      </section>
    </div>
  );
}
