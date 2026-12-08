"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  CircleDot,
  Clock,
  Clock3,
  Flag,
  FolderKanban,
  History,
  Plus,
  Tag,
  Users,
} from "lucide-react";
import { formatMinutes } from "@/lib/control/people";
import { CustomFieldTypeIcon, EstimatePickerMenu, Menu, MultiSelectMenu } from "./task-bits";
import { PRIORITY_META, TASK_STATUS_META, type TaskCustomFieldValue, type TaskCustomFieldValues, type TaskViewMember, type TaskViewTask } from "@/types/control/task-view";
import { createTaskCustomFieldInline, getTaskFieldConfigInline } from "../tasks/inline-actions";
import type { TaskPatch } from "@/types/control/task-view";
import type { TaskCustomFieldType } from "@/types/control/task-view";
import styles from "./task-list.module.css";

const PROPERTY_TYPES: { type: TaskCustomFieldType; name: string; hint: string }[] = [
  { type: "text", name: "Text", hint: "Short notes and labels" },
  { type: "number", name: "Number", hint: "Counts, scores, or amounts" },
  { type: "dropdown", name: "Select", hint: "Choose one option" },
  { type: "multi_select", name: "Multi-select", hint: "Choose several options" },
  { type: "date", name: "Date", hint: "A custom date" },
  { type: "checkbox", name: "Checkbox", hint: "A simple yes or no" },
  { type: "url", name: "URL", hint: "A link to a page or file" },
  { type: "email", name: "Email", hint: "An email address" },
  { type: "phone", name: "Phone", hint: "A contact number" },
];

export default function TaskCustomFields({
  taskId,
  taskTypeId,
  values,
  task,
  members,
  showCoreProperties = false,
  applyPatch,
}: {
  taskId: string;
  taskTypeId: string | null;
  values: TaskCustomFieldValues;
  task: TaskViewTask;
  members: TaskViewMember[];
  showCoreProperties?: boolean;
  applyPatch: (taskId: string, patch: TaskPatch) => Promise<boolean>;
}) {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getTaskFieldConfigInline>> | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [propertyType, setPropertyType] = useState<TaskCustomFieldType | null>(null);
  const [propertyMenuOpen, setPropertyMenuOpen] = useState(false);
  const [propertyName, setPropertyName] = useState("");
  const [propertyOptions, setPropertyOptions] = useState("");
  const [propertyError, setPropertyError] = useState<string | null>(null);
  const [creatingProperty, setCreatingProperty] = useState(false);
  const [estimateMenuOpen, setEstimateMenuOpen] = useState(false);
  const [multiMenuFieldId, setMultiMenuFieldId] = useState<string | null>(null);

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

  async function addProperty() {
    if (!propertyType || !propertyName.trim()) return;
    setCreatingProperty(true);
    setPropertyError(null);
    let result: Awaited<ReturnType<typeof createTaskCustomFieldInline>>;
    try {
      result = await createTaskCustomFieldInline({
        name: propertyName,
        fieldType: propertyType,
        options: propertyType === "dropdown" || propertyType === "multi_select" ? propertyOptions.split(/\r?\n/) : [],
        taskTypeId,
      });
    } catch {
      setCreatingProperty(false);
      setPropertyError("Could not add this property. Please try again.");
      return;
    }
    setCreatingProperty(false);
    if (!result.ok) {
      setPropertyError(result.error);
      return;
    }
    const refreshed = await getTaskFieldConfigInline();
    setConfig(refreshed);
    setPropertyType(null);
    setPropertyName("");
    setPropertyOptions("");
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

  // The full task page (the only caller passing showCoreProperties)
  // gets the Notion document skin: icon-labelled property rows with
  // no heading, and "+ Add a property" as a ghost row at the end of
  // the list. The modal renders the original layout, unchanged.
  const page = showCoreProperties;

  function togglePropertyMenu() {
    setPropertyMenuOpen((open) => !open);
    setPropertyType(null);
    setPropertyError(null);
  }

  const propertyPicker =
    propertyMenuOpen && propertyType === null ? (
      <div className={styles.propertyTypePicker} aria-label="Choose a property type">
        {PROPERTY_TYPES.map((item) => (
          <button type="button" key={item.type} onClick={() => { setPropertyType(item.type); setPropertyMenuOpen(false); setPropertyError(null); }}>
            <span className={styles.propertyTypeIcon}><CustomFieldTypeIcon type={item.type} size={15} /></span>
            <span><strong>{item.name}</strong><small>{item.hint}</small></span>
          </button>
        ))}
      </div>
    ) : null;

  const propertyForm = propertyType ? (
    <div className={styles.propertyCreateForm}>
      <div className={styles.propertyCreateTop}><strong>New {PROPERTY_TYPES.find((item) => item.type === propertyType)?.name} property</strong><button type="button" aria-label="Close property form" onClick={() => setPropertyType(null)}>×</button></div>
      <label>Property name<input autoFocus maxLength={80} value={propertyName} onChange={(event) => setPropertyName(event.target.value)} placeholder="e.g. Thumbnail URL" /></label>
      {(propertyType === "dropdown" || propertyType === "multi_select") && <label>Options <small>One option per line</small><textarea value={propertyOptions} onChange={(event) => setPropertyOptions(event.target.value)} placeholder={"Not started\nIn progress\nDone"} /></label>}
      {propertyError && <p className={styles.propertyError} role="alert">{propertyError}</p>}
      <div className={styles.propertyCreateActions}><button type="button" onClick={() => setPropertyType(null)}>Cancel</button><button type="button" disabled={creatingProperty || !propertyName.trim() || ((propertyType === "dropdown" || propertyType === "multi_select") && !propertyOptions.trim())} onClick={() => void addProperty()}>{creatingProperty ? "Adding…" : "Add property"}</button></div>
    </div>
  ) : null;

  return (
    <section className={`${styles.taskProperties} ${page ? styles.taskPropertiesPage : ""}`} aria-label="Task type and custom fields">
      {!page && (
        <>
          <div className={styles.taskPropertiesHeading}>
            <p className={styles.modalSectionLabel}>Properties</p>
            <button type="button" className={styles.addPropertyButton} onClick={togglePropertyMenu} aria-expanded={propertyMenuOpen || propertyType !== null}>
              <span aria-hidden="true">＋</span> Add a property
            </button>
          </div>
          {propertyPicker}
          {propertyForm}
        </>
      )}
      {showCoreProperties && <>
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <CircleDot size={15} />}Status</span>
        <select className={styles.taskPropertyControl} value={task.status} onChange={(event) => void applyPatch(taskId, { status: event.target.value as TaskViewTask["status"] })}>
          {TASK_STATUS_META.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
        </select>
      </label>
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <Users size={15} />}Assign</span>
        <select className={styles.taskPropertyControl} value={task.assignedTo ?? ""} onChange={(event) => void applyPatch(taskId, { assigned_to: event.target.value || null })}>
          <option value="">Unassigned</option>
          {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </label>
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <CalendarDays size={15} />}Date</span>
        <input className={styles.taskPropertyControl} type="date" value={task.dueDate ?? ""} onChange={(event) => void applyPatch(taskId, { due_date: event.target.value || null })} />
      </label>
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <CalendarDays size={15} />}Start date</span>
        <input className={styles.taskPropertyControl} type="date" value={task.startDate ?? ""} onChange={(event) => void applyPatch(taskId, { start_date: event.target.value || null })} />
      </label>
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <Flag size={15} />}Priority</span>
        <select className={styles.taskPropertyControl} value={task.priority} onChange={(event) => void applyPatch(taskId, { priority: event.target.value as TaskViewTask["priority"] })}>
          {PRIORITY_META.map((priority) => <option key={priority.value} value={priority.value}>{priority.label}</option>)}
        </select>
      </label>
      <div className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <Clock3 size={15} />}Estimate</span>
        <span className={styles.menuWrap}>
          <button type="button" className={styles.taskPropertyControl} onClick={() => setEstimateMenuOpen((open) => !open)} aria-expanded={estimateMenuOpen}>
            {task.estimateMinutes != null && task.estimateMinutes > 0 ? formatMinutes(task.estimateMinutes) : page ? "Empty" : "No estimate"}
          </button>
          <Menu open={estimateMenuOpen} onClose={() => setEstimateMenuOpen(false)}>
            <EstimatePickerMenu
              current={task.estimateMinutes}
              onCommit={(minutes) => {
                setEstimateMenuOpen(false);
                void applyPatch(taskId, { estimate_minutes: minutes });
              }}
            />
          </Menu>
        </span>
      </div>
      <div className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <FolderKanban size={15} />}Project</span>
        <Link href={`/control/projects/${task.projectId}`} className={styles.taskPropertyControl} style={{ textDecoration: "none" }}>
          {task.projectName ?? "Open project"}
        </Link>
      </div>
      <div className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <Clock size={15} />}Created</span>
        <span className={styles.taskPropertyControl}>{task.createdAt.slice(0, 10)}</span>
      </div>
      <div className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <History size={15} />}Updated</span>
        <span className={styles.taskPropertyControl}>{task.updatedAt.slice(0, 10)}</span>
      </div>
      </>}
      <label className={styles.taskPropertyRow}>
        <span className={styles.railLabel}>{page && <Tag size={15} />}Task type</span>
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
        <div className={styles.taskCustomFieldGrid}>
          {visibleFields.map((field) => {
            const value = values[field.id];
            if (field.fieldType === "multi_select") {
              const selected = Array.isArray(value)
                ? value.filter((item): item is string => typeof item === "string")
                : [];
              return (
                <div key={field.id} className={styles.taskPropertyRow}>
                  <span className={styles.railLabel}>{page && <CustomFieldTypeIcon type={field.fieldType} size={15} />}{field.name}</span>
                  <span className={styles.menuWrap}>
                    <button
                      type="button"
                      className={styles.railBtn}
                      onClick={() =>
                        setMultiMenuFieldId(
                          multiMenuFieldId === field.id ? null : field.id
                        )
                      }
                      aria-expanded={multiMenuFieldId === field.id}
                    >
                      {selected.length > 0 ? selected.join(", ") : page ? "Empty" : "Choose…"}
                    </button>
                    <Menu
                      open={multiMenuFieldId === field.id}
                      onClose={() => setMultiMenuFieldId(null)}
                    >
                      <MultiSelectMenu
                        label={field.name}
                        options={field.options}
                        values={selected}
                        onChange={(next) =>
                          void saveValue(field.id, next.length > 0 ? next : null)
                        }
                      />
                    </Menu>
                  </span>
                </div>
              );
            }
            return (
              <label key={field.id} className={styles.taskPropertyRow}>
                <span className={styles.railLabel}>{page && <CustomFieldTypeIcon type={field.fieldType} size={15} />}{field.name}</span>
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
                    <option value="">{page ? "Empty" : "Choose…"}</option>
                    {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                ) : (
                  <input
                    className={styles.modalAddInput}
                    type={field.fieldType === "number" ? "number" : field.fieldType === "date" ? "date" : field.fieldType === "url" ? "url" : field.fieldType === "email" ? "email" : field.fieldType === "phone" ? "tel" : "text"}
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
                    placeholder={page ? "Empty" : "Add a value"}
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
      {page && (
        <>
          {propertyPicker}
          {propertyForm}
          <button
            type="button"
            className={styles.addPropertyGhost}
            onClick={togglePropertyMenu}
            aria-expanded={propertyMenuOpen || propertyType !== null}
          >
            <Plus size={15} /> Add a property
          </button>
        </>
      )}
    </section>
  );
}
