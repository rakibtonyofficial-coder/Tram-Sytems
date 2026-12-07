"use client";

import { useMemo, useState } from "react";
import {
  ACTION_MAP,
  ACTIONS,
  CONDITION_FIELDS,
  DISABLED_ACTIONS,
  TRIGGER_MAP,
  type ActionConfigField,
  type ActionDef,
  type AutomationEntity,
  type ConditionFieldDef,
  type WorkflowAction,
  type WorkflowCondition,
} from "@/lib/control/automation-catalog";
import {
  conditionStatusOptions,
  operatorLabel,
  validateWorkflowDefinition,
  type Option,
} from "../../lib";
import { saveWorkflow } from "./actions";
import SoonBadge from "../../../ui/soon-badge";
import styles from "../../../ui/ui.module.css";

// ---------------------------------------------------------
// Row state: everything is a string while editing. Money is
// typed in major units and converted to integer cents only
// when the definition is serialized into the hidden fields
// (the engine speaks cents — see automation-catalog.ts).
// ---------------------------------------------------------

type ConditionRow = { field: string; operator: string; value: string };
type ActionRow = { type: string; config: Record<string, string> };

export type BuilderProps = {
  workflowId: string;
  triggerType: string;
  entity: AutomationEntity;
  initialName: string;
  initialDescription: string;
  initialFrequency: string;
  initialConditions: WorkflowCondition[];
  initialActions: WorkflowAction[];
  members: Option[];
  projects: Option[];
  stages: Option[];
};

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

function storedValueToString(
  kind: "money" | "number" | "other",
  value: unknown,
): string {
  if (value == null) return "";
  if (kind === "money" && typeof value === "number") return centsToInput(value);
  return String(value);
}

function fieldDefFor(
  entity: AutomationEntity,
  field: string,
): ConditionFieldDef | undefined {
  return (CONDITION_FIELDS[entity] ?? []).find((def) => def.field === field);
}

function defaultConditionValue(
  entity: AutomationEntity,
  def: ConditionFieldDef,
  props: BuilderProps,
): string {
  const statusOptions = conditionStatusOptions(entity, def.field);
  if (statusOptions) return statusOptions[0]?.value ?? "";
  switch (def.valueKind) {
    case "member":
      return props.members[0]?.id ?? "";
    case "stage":
      return props.stages[0]?.id ?? "";
    case "project":
      return props.projects[0]?.id ?? "";
    default:
      return "";
  }
}

function blankCondition(props: BuilderProps): ConditionRow {
  const def = (CONDITION_FIELDS[props.entity] ?? [])[0];
  if (!def) return { field: "", operator: "eq", value: "" };
  return {
    field: def.field,
    operator: def.operators[0],
    value: defaultConditionValue(props.entity, def, props),
  };
}

function actionRowFromStored(
  action: WorkflowAction,
): ActionRow {
  const def = ACTION_MAP[action.type];
  const config: Record<string, string> = {};
  for (const field of def?.configFields ?? []) {
    const kind =
      field.kind === "money"
        ? "money"
        : field.kind === "number"
          ? "number"
          : "other";
    config[field.key] = storedValueToString(kind, action.config[field.key]);
  }
  // Keep any config keys the catalog no longer describes, so a
  // save never silently drops data.
  for (const [key, value] of Object.entries(action.config)) {
    if (!(key in config)) config[key] = storedValueToString("other", value);
  }
  return { type: action.type, config };
}

function blankAction(props: BuilderProps): ActionRow {
  const def = ACTIONS.find((action) => action.appliesTo.includes(props.entity));
  return { type: def?.type ?? "create_notification", config: {} };
}

export default function WorkflowBuilder(props: BuilderProps) {
  const { entity } = props;
  const trigger = TRIGGER_MAP[props.triggerType];
  const conditionFields = useMemo(
    () => CONDITION_FIELDS[entity] ?? [],
    [entity],
  );
  const actionDefs = useMemo(
    () => ACTIONS.filter((action) => action.appliesTo.includes(entity)),
    [entity],
  );

  const [conditions, setConditions] = useState<ConditionRow[]>(() =>
    props.initialConditions.map((condition) => {
      const def = fieldDefFor(entity, condition.field);
      return {
        field: condition.field,
        operator: condition.operator,
        value: storedValueToString(
          def?.valueKind === "money" ? "money" : "other",
          condition.value,
        ),
      };
    }),
  );
  const [actions, setActions] = useState<ActionRow[]>(() =>
    props.initialActions.map(actionRowFromStored),
  );

  // ----- serialization (engine units) -----
  const serializedConditions: WorkflowCondition[] = conditions.map((row) => {
    const def = fieldDefFor(entity, row.field);
    let value: string | number = row.value;
    if (def?.valueKind === "money" && row.value.trim() !== "") {
      const parsed = Number.parseFloat(row.value);
      value = Number.isFinite(parsed) ? Math.round(parsed * 100) : row.value;
    }
    return { field: row.field, operator: row.operator, value };
  });

  const serializedActions: WorkflowAction[] = actions.map((row) => {
    const def = ACTION_MAP[row.type];
    const config: Record<string, unknown> = {};
    for (const field of def?.configFields ?? []) {
      const raw = (row.config[field.key] ?? "").trim();
      if (raw === "") continue;
      if (field.kind === "money") {
        const parsed = Number.parseFloat(raw);
        config[field.key] = Number.isFinite(parsed)
          ? Math.round(parsed * 100)
          : raw;
      } else if (field.kind === "number") {
        const parsed = Number.parseInt(raw, 10);
        config[field.key] = Number.isFinite(parsed) ? parsed : raw;
      } else {
        config[field.key] = raw;
      }
    }
    return { type: row.type, config };
  });

  const validationErrors = validateWorkflowDefinition({
    entity,
    conditions: serializedConditions,
    actions: serializedActions,
  });

  // ----- condition row helpers -----
  function updateCondition(index: number, next: Partial<ConditionRow>) {
    setConditions((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...next } : row)),
    );
  }

  function changeConditionField(index: number, field: string) {
    const def = fieldDefFor(entity, field);
    if (!def) return;
    updateCondition(index, {
      field,
      operator: def.operators[0],
      value: defaultConditionValue(entity, def, props),
    });
  }

  function conditionValueControl(index: number, row: ConditionRow) {
    const def = fieldDefFor(entity, row.field);
    if (!def) return null;
    const statusOptions = conditionStatusOptions(entity, row.field);
    const selectProps = {
      className: styles.select,
      value: row.value,
      onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
        updateCondition(index, { value: event.target.value }),
      "aria-label": "Condition value",
    };

    if (statusOptions) {
      return (
        <select {...selectProps}>
          {statusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }
    switch (def.valueKind) {
      case "member":
        return (
          <select {...selectProps}>
            <option value="">Select a member</option>
            {props.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.label}
              </option>
            ))}
          </select>
        );
      case "stage":
        return (
          <select {...selectProps}>
            <option value="">Select a stage</option>
            {props.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.label}
              </option>
            ))}
          </select>
        );
      case "project":
        return (
          <select {...selectProps}>
            <option value="">Select a project</option>
            {props.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.label}
              </option>
            ))}
          </select>
        );
      case "money":
        return (
          <input
            className={styles.input}
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={row.value}
            onChange={(event) =>
              updateCondition(index, { value: event.target.value })
            }
            aria-label="Condition value"
          />
        );
      case "tag":
        return (
          <input
            className={styles.input}
            type="text"
            placeholder="Tag name, e.g. VIP"
            value={row.value}
            onChange={(event) =>
              updateCondition(index, { value: event.target.value })
            }
            aria-label="Condition value"
          />
        );
      default:
        return (
          <input
            className={styles.input}
            type="text"
            placeholder="Value"
            value={row.value}
            onChange={(event) =>
              updateCondition(index, { value: event.target.value })
            }
            aria-label="Condition value"
          />
        );
    }
  }

  // ----- action row helpers -----
  function updateAction(index: number, next: Partial<ActionRow>) {
    setActions((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...next } : row)),
    );
  }

  function updateActionConfig(index: number, key: string, value: string) {
    setActions((rows) =>
      rows.map((row, i) =>
        i === index ? { ...row, config: { ...row.config, [key]: value } } : row,
      ),
    );
  }

  function moveAction(index: number, direction: -1 | 1) {
    setActions((rows) => {
      const target = index + direction;
      if (target < 0 || target >= rows.length) return rows;
      const next = [...rows];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function configControl(
    actionIndex: number,
    row: ActionRow,
    field: ActionConfigField,
  ) {
    const value = row.config[field.key] ?? "";
    const onSelect = (event: React.ChangeEvent<HTMLSelectElement>) =>
      updateActionConfig(actionIndex, field.key, event.target.value);
    const onInput = (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => updateActionConfig(actionIndex, field.key, event.target.value);

    switch (field.kind) {
      case "textarea":
        return (
          <textarea
            className={styles.textarea}
            value={value}
            onChange={onInput}
            placeholder="You can use {name}, {company}, {amount}, {stage}, {email}, {due_date}"
          />
        );
      case "member":
        return (
          <select className={styles.select} value={value} onChange={onSelect}>
            <option value="">Select a member</option>
            {props.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.label}
              </option>
            ))}
          </select>
        );
      case "project":
        return (
          <select className={styles.select} value={value} onChange={onSelect}>
            <option value="">Use the record&rsquo;s project</option>
            {props.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.label}
              </option>
            ))}
          </select>
        );
      case "stage":
        return (
          <select className={styles.select} value={value} onChange={onSelect}>
            <option value="">Select a stage</option>
            {props.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.label}
              </option>
            ))}
          </select>
        );
      case "status":
      case "select":
        return (
          <select className={styles.select} value={value} onChange={onSelect}>
            <option value="">
              {field.required ? "Select…" : "No change"}
            </option>
            {(field.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        );
      case "money":
        return (
          <input
            className={styles.input}
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={value}
            onChange={onInput}
          />
        );
      case "number":
        return (
          <input
            className={styles.input}
            type="number"
            min={0}
            step={1}
            placeholder="0"
            value={value}
            onChange={onInput}
          />
        );
      default:
        return (
          <input
            className={styles.input}
            type="text"
            value={value}
            onChange={onInput}
            placeholder={
              field.key === "title" || field.key === "name"
                ? "You can use {name}, {company}, {amount}, {stage}, {email}, {due_date}"
                : undefined
            }
          />
        );
    }
  }

  return (
    <form action={saveWorkflow} className={styles.form}>
      <input type="hidden" name="id" value={props.workflowId} />
      <input
        type="hidden"
        name="conditions"
        value={JSON.stringify(serializedConditions)}
      />
      <input
        type="hidden"
        name="actions"
        value={JSON.stringify(serializedActions)}
      />

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Details</h2>
        <p className={styles.panelHint}>
          What this workflow is called and what it is for.
        </p>
        <div className={styles.form}>
          <label className={styles.field}>
            <span className={styles.label}>Name</span>
            <input
              className={styles.input}
              name="name"
              defaultValue={props.initialName}
              required
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Description</span>
            <textarea
              className={styles.textarea}
              name="description"
              defaultValue={props.initialDescription}
              placeholder="Optional — what does this workflow do, in one line?"
            />
          </label>
        </div>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>
          Trigger — {trigger?.label ?? props.triggerType}
        </h2>
        <p className={styles.panelHint}>
          {trigger?.description ??
            "The event that starts this workflow. The trigger is fixed after creation."}
        </p>
        {props.triggerType === "scheduled" ? (
          <label className={styles.field} style={{ maxWidth: 320 }}>
            <span className={styles.label}>Run frequency</span>
            <select
              className={styles.select}
              name="frequency"
              defaultValue={
                props.initialFrequency === "weekly" ? "weekly" : "daily"
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
        ) : (
          <p className={styles.panelHint} style={{ margin: 0 }}>
            The trigger cannot be changed — create a new workflow if you need
            a different starting event.
          </p>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Conditions</h2>
        <p className={styles.panelHint}>
          All conditions must pass for the actions to run (AND). Leave empty
          to run for every matching event.
        </p>
        {entity === "none" ? (
          <p className={styles.panelHint} style={{ margin: 0 }}>
            No conditions for scheduled workflows — there is no record to
            check them against. The workflow runs whenever its schedule comes
            due in a sweep.
          </p>
        ) : conditionFields.length === 0 ? (
          <p className={styles.panelHint} style={{ margin: 0 }}>
            No condition fields are available for this trigger.
          </p>
        ) : (
          <div className={styles.form}>
            {conditions.map((row, index) => (
              <div
                key={index}
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <div style={{ flex: "1 1 170px" }}>
                  <select
                    className={styles.select}
                    value={row.field}
                    onChange={(event) =>
                      changeConditionField(index, event.target.value)
                    }
                    aria-label="Condition field"
                  >
                    {conditionFields.map((def) => (
                      <option key={def.field} value={def.field}>
                        {def.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: "0 1 160px" }}>
                  <select
                    className={styles.select}
                    value={row.operator}
                    onChange={(event) =>
                      updateCondition(index, { operator: event.target.value })
                    }
                    aria-label="Condition operator"
                  >
                    {(fieldDefFor(entity, row.field)?.operators ?? []).map(
                      (operator) => (
                        <option key={operator} value={operator}>
                          {operatorLabel(operator)}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div style={{ flex: "2 1 220px" }}>
                  {conditionValueControl(index, row)}
                </div>
                <button
                  type="button"
                  className={`${styles.btnDanger} ${styles.btnSmall}`}
                  onClick={() =>
                    setConditions((rows) => rows.filter((_, i) => i !== index))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <div>
              <button
                type="button"
                className={`${styles.btnGhost} ${styles.btnSmall}`}
                onClick={() =>
                  setConditions((rows) => [...rows, blankCondition(props)])
                }
              >
                + Add condition
              </button>
            </div>
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Actions</h2>
        <p className={styles.panelHint}>
          Steps run in order, top to bottom. Text fields can use placeholders:{" "}
          {"{name}"}, {"{company}"}, {"{amount}"}, {"{stage}"}, {"{email}"},{" "}
          {"{due_date}"} — filled in from the record that triggered the run.
        </p>
        <div className={styles.form}>
          {actions.map((row, index) => {
            const def: ActionDef | undefined = ACTION_MAP[row.type];
            return (
              <div
                key={index}
                style={{
                  border: "1px solid var(--tc-border)",
                  borderRadius: 14,
                  padding: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  <span className={styles.badge}>Step {index + 1}</span>
                  <div style={{ flex: "1 1 220px" }}>
                    <select
                      className={styles.select}
                      value={row.type}
                      onChange={(event) =>
                        updateAction(index, {
                          type: event.target.value,
                          config: {},
                        })
                      }
                      aria-label="Action type"
                    >
                      {actionDefs.map((actionDef) => (
                        <option key={actionDef.type} value={actionDef.type}>
                          {actionDef.label}
                        </option>
                      ))}
                      {!def && (
                        <option value={row.type}>{row.type} (unknown)</option>
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                    onClick={() => moveAction(index, -1)}
                    disabled={index === 0}
                  >
                    ↑ Up
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnGhost} ${styles.btnSmall}`}
                    onClick={() => moveAction(index, 1)}
                    disabled={index === actions.length - 1}
                  >
                    ↓ Down
                  </button>
                  <button
                    type="button"
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                    onClick={() =>
                      setActions((rows) => rows.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </button>
                </div>
                {def ? (
                  def.configFields.length > 0 ? (
                    <div className={styles.formRow}>
                      {def.configFields.map((field) => (
                        <label key={field.key} className={styles.field}>
                          <span className={styles.label}>
                            {field.label}
                            {field.required ? " *" : ""}
                          </span>
                          {configControl(index, row, field)}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className={styles.panelHint} style={{ margin: 0 }}>
                      This step needs no settings.
                    </p>
                  )
                ) : (
                  <p className={styles.panelHint} style={{ margin: 0 }}>
                    This action type is not in the catalog anymore — it will be
                    skipped when the workflow runs. Remove it or pick another
                    action.
                  </p>
                )}
              </div>
            );
          })}
          <div className={styles.linkRow}>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
              onClick={() => setActions((rows) => [...rows, blankAction(props)])}
            >
              + Add action
            </button>
          </div>
          {DISABLED_ACTIONS.map((disabled) => (
            <div
              key={disabled.type}
              style={{
                display: "flex",
                gap: 10,
                alignItems: "center",
                opacity: 0.55,
                border: "1px dashed var(--tc-border)",
                borderRadius: 14,
                padding: "12px 16px",
              }}
            >
              <span className={styles.badge}>{disabled.label}</span>
              <SoonBadge />
              <span className={styles.cellMuted}>
                Not available yet — {disabled.reason}.
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Validation</h2>
        {validationErrors.length === 0 ? (
          <p className={styles.panelHint} style={{ margin: 0 }}>
            This workflow passes every check and is ready to save.
            {props.entity === "none"
              ? ""
              : " Saving an active workflow bumps its version."}
          </p>
        ) : (
          <>
            <p className={styles.panelHint}>
              Fix these before saving — the same checks run again on the
              server, and a workflow that fails them cannot be saved:
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {validationErrors.map((error, index) => (
                <li
                  key={index}
                  style={{ color: "#B42318", fontSize: 13, marginBottom: 6 }}
                >
                  {error}
                </li>
              ))}
            </ul>
          </>
        )}
        <div style={{ marginTop: 16 }}>
          <button type="submit" className={styles.btnPrimary}>
            Save workflow
          </button>
        </div>
      </section>
    </form>
  );
}
