"use client";

import { useState } from "react";
import {
  isValidCondition,
  LEAD_STATUSES,
  LIFECYCLE_STAGES,
  SEGMENT_FIELDS,
  SEGMENT_FIELD_KEYS,
  type SegmentCondition,
  type SegmentFilters,
} from "../model";
import { saveSegmentFilters } from "../actions";
import styles from "../../../ui/ui.module.css";

export type BuilderOption = { id: string; name: string };

type FilterBuilderProps = {
  segmentId: string;
  initialFilters: SegmentFilters;
  companies: BuilderOption[];
  members: BuilderOption[];
  tags: BuilderOption[];
};

function defaultValueFor(field: string, props: FilterBuilderProps): string {
  const kind = SEGMENT_FIELDS[field]?.kind;
  switch (kind) {
    case "stage":
      return LIFECYCLE_STAGES[0];
    case "leadStatus":
      return LEAD_STATUSES[0];
    case "company":
      return props.companies[0]?.id ?? "";
    case "member":
      return props.members[0]?.id ?? "";
    case "tag":
      return props.tags[0]?.id ?? "";
    default:
      return "";
  }
}

function blankCondition(props: FilterBuilderProps): SegmentCondition {
  const field = "lifecycle_stage";
  return {
    field,
    op: SEGMENT_FIELDS[field].ops[0].value,
    value: defaultValueFor(field, props),
  };
}

export default function FilterBuilder(props: FilterBuilderProps) {
  const { segmentId, initialFilters } = props;
  const [match, setMatch] = useState<"all" | "any">(initialFilters.match);
  const [conditions, setConditions] = useState<SegmentCondition[]>(
    initialFilters.conditions.length > 0
      ? initialFilters.conditions
      : [blankCondition(props)]
  );

  function updateRow(index: number, next: Partial<SegmentCondition>) {
    setConditions((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...next } : row))
    );
  }

  function changeField(index: number, field: string) {
    updateRow(index, {
      field,
      op: SEGMENT_FIELDS[field].ops[0].value,
      value: defaultValueFor(field, props),
    });
  }

  function removeRow(index: number) {
    setConditions((rows) => rows.filter((_, i) => i !== index));
  }

  function addRow() {
    setConditions((rows) => [...rows, blankCondition(props)]);
  }

  function valueControl(index: number, condition: SegmentCondition) {
    const kind = SEGMENT_FIELDS[condition.field]?.kind;
    const common = {
      className: styles.select,
      value: condition.value,
      onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
        updateRow(index, { value: event.target.value }),
    };

    switch (kind) {
      case "stage":
        return (
          <select {...common}>
            {LIFECYCLE_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>
        );
      case "leadStatus":
        return (
          <select {...common}>
            {LEAD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        );
      case "company":
      case "member":
      case "tag": {
        const options =
          kind === "company"
            ? props.companies
            : kind === "member"
              ? props.members
              : props.tags;
        if (options.length === 0) {
          return (
            <select className={styles.select} disabled value="">
              <option value="">
                {kind === "company"
                  ? "No companies yet"
                  : kind === "member"
                    ? "No team members yet"
                    : "No tags yet"}
              </option>
            </select>
          );
        }
        return (
          <select {...common}>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        );
      }
      case "date":
        return (
          <input
            className={styles.input}
            type="date"
            value={condition.value}
            onChange={(event) => updateRow(index, { value: event.target.value })}
          />
        );
      case "number":
        return (
          <input
            className={styles.input}
            type="number"
            min={0}
            max={100}
            placeholder="0–100"
            value={condition.value}
            onChange={(event) => updateRow(index, { value: event.target.value })}
          />
        );
      default:
        return (
          <input
            className={styles.input}
            type="text"
            placeholder="e.g. Facebook"
            value={condition.value}
            onChange={(event) => updateRow(index, { value: event.target.value })}
          />
        );
    }
  }

  const serialized = JSON.stringify({
    match,
    conditions: conditions.filter(
      (condition) => condition.value.trim() !== "" && isValidCondition(condition)
    ),
  });

  return (
    <form action={saveSegmentFilters} className={styles.form}>
      <input type="hidden" name="id" value={segmentId} />
      <input type="hidden" name="filters" value={serialized} />

      <label className={styles.field} style={{ maxWidth: 340 }}>
        <span className={styles.label}>Combine conditions</span>
        <select
          className={styles.select}
          value={match}
          onChange={(event) => setMatch(event.target.value as "all" | "any")}
        >
          <option value="all">Match ALL conditions (AND)</option>
          <option value="any">Match ANY condition (OR)</option>
        </select>
      </label>

      {conditions.map((condition, index) => (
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
              value={condition.field}
              onChange={(event) => changeField(index, event.target.value)}
              aria-label="Condition field"
            >
              {SEGMENT_FIELD_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SEGMENT_FIELDS[key].label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: "0 1 150px" }}>
            <select
              className={styles.select}
              value={condition.op}
              onChange={(event) => updateRow(index, { op: event.target.value })}
              aria-label="Condition operator"
            >
              {(SEGMENT_FIELDS[condition.field]?.ops ?? []).map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: "2 1 220px" }}>{valueControl(index, condition)}</div>
          <button
            type="button"
            className={`${styles.btnDanger} ${styles.btnSmall}`}
            onClick={() => removeRow(index)}
          >
            Remove
          </button>
        </div>
      ))}

      <div className={styles.linkRow}>
        <button
          type="button"
          className={`${styles.btnGhost} ${styles.btnSmall}`}
          onClick={addRow}
        >
          + Add condition
        </button>
        <button type="submit" className={styles.btnPrimary}>
          Save filters
        </button>
      </div>
      <p className={styles.panelHint} style={{ margin: 0 }}>
        Rows with an empty value are ignored when saving. An empty condition
        list matches every contact in the workspace.
      </p>
    </form>
  );
}
