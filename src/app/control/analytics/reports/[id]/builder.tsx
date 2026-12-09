"use client";

import { useMemo, useState } from "react";
import type {
  FieldDef,
  FilterOperator,
  ReportDefinition,
  ReportRangePreset,
} from "@/lib/control/reports-engine";
import { saveReport } from "./actions";
import styles from "../../../ui/ui.module.css";

// ---------------------------------------------------------
// The reports engine itself is server-only (it pulls in
// next/headers via the Supabase server client), so this
// builder receives the source's catalog data as props and
// validates locally against it — the same checks
// validateDefinition runs. The server save re-validates with
// the real validateDefinition before anything is stored.
//
// Money while editing is always in MAJOR units. On
// serialization, values for money_cents fields are converted
// to integer cents (×100); money_major and number values are
// stored as typed. The engine documents the same contract.
// ---------------------------------------------------------

type FilterRow = { field: string; operator: string; value: string };

export type ReportBuilderProps = {
  reportId: string;
  source: string;
  fields: FieldDef[];
  dateField: string;
  rangePresets: { value: ReportRangePreset; label: string }[];
  initialName: string;
  initialDescription: string;
  initialDefinition: ReportDefinition;
};

const OPERATOR_LABELS: Record<string, string> = {
  eq: "is",
  neq: "is not",
  contains: "contains",
  gte: "is at least",
  lte: "is at most",
};

function isNumericKind(field: FieldDef): boolean {
  return (
    field.kind === "number" ||
    field.kind === "money_cents" ||
    field.kind === "money_major"
  );
}

/** Stored definition value → what the input shows (major units). */
function storedToUi(field: FieldDef | undefined, value: string | number): string {
  if (value === "" || value === null || value === undefined) return "";
  if (field?.kind === "money_cents" && typeof value === "number") {
    return String(value / 100);
  }
  return String(value);
}

/** Input value (major units) → stored definition value. */
function uiToStored(field: FieldDef | undefined, ui: string): string | number {
  const trimmed = ui.trim();
  if (trimmed === "") return "";
  if (!field) return trimmed;
  if (field.kind === "money_cents") {
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : trimmed;
  }
  if (field.kind === "money_major" || field.kind === "number") {
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : trimmed;
  }
  return trimmed;
}

export default function ReportBuilder(props: ReportBuilderProps) {
  const { fields } = props;
  const fieldByKey = useMemo(() => {
    const map = new Map<string, FieldDef>();
    for (const field of fields) map.set(field.key, field);
    return map;
  }, [fields]);

  const filterableFields = useMemo(
    () => fields.filter((f) => f.filterable),
    [fields],
  );
  const groupableFields = useMemo(
    () => fields.filter((f) => f.groupable),
    [fields],
  );
  const summableFields = useMemo(
    () => fields.filter((f) => f.summable),
    [fields],
  );
  const dateFieldLabel =
    fieldByKey.get(props.dateField)?.label ?? props.dateField;

  const [range, setRange] = useState<ReportRangePreset>(
    props.initialDefinition.range,
  );
  const [selectedColumns, setSelectedColumns] = useState<string[]>(
    props.initialDefinition.columns,
  );
  const [mode, setMode] = useState<"rows" | "grouped">(
    props.initialDefinition.groupBy ? "grouped" : "rows",
  );
  const [groupBy, setGroupBy] = useState<string>(
    props.initialDefinition.groupBy ?? groupableFields[0]?.key ?? "",
  );
  const [aggFn, setAggFn] = useState<"count" | "sum">(
    props.initialDefinition.aggregate.fn,
  );
  const [aggField, setAggField] = useState<string>(
    props.initialDefinition.aggregate.field ?? summableFields[0]?.key ?? "",
  );
  const [filterRows, setFilterRows] = useState<FilterRow[]>(() =>
    props.initialDefinition.filters.map((filter) => {
      const field = props.fields.find((f) => f.key === filter.field);
      return {
        field: filter.field,
        operator: filter.operator,
        value: storedToUi(field, filter.value),
      };
    }),
  );

  // ----- serialization (engine units) -----
  const definition: ReportDefinition = {
    columns: fields
      .filter((f) => selectedColumns.includes(f.key))
      .map((f) => f.key),
    filters: filterRows.map((row) => ({
      field: row.field,
      operator: row.operator as FilterOperator,
      value: uiToStored(fieldByKey.get(row.field), row.value),
    })),
    groupBy: mode === "grouped" ? groupBy || null : null,
    aggregate: {
      fn: aggFn,
      field: aggFn === "sum" ? aggField || null : null,
    },
    range,
  };

  // ----- live validation (mirrors validateDefinition) -----
  const issues: string[] = [];
  for (const column of definition.columns) {
    if (!fieldByKey.has(column)) {
      issues.push(`Unknown column "${column}".`);
    }
  }
  definition.filters.forEach((filter, index) => {
    const label = `Filter ${index + 1}`;
    const field = fieldByKey.get(filter.field);
    if (!field) {
      issues.push(`${label} uses unknown field "${filter.field}".`);
      return;
    }
    if (!field.filterable) {
      issues.push(`${label}: "${field.label}" cannot be filtered on.`);
    }
    if (!field.operators.includes(filter.operator)) {
      issues.push(
        `${label}: operator "${filter.operator}" is not allowed for "${field.label}".`,
      );
    }
  });
  if (definition.groupBy) {
    const groupField = fieldByKey.get(definition.groupBy);
    if (!groupField) {
      issues.push(`Group-by field "${definition.groupBy}" does not exist.`);
    } else if (!groupField.groupable) {
      issues.push(`"${groupField.label}" cannot be used to group rows.`);
    }
  }
  if (definition.aggregate.fn === "sum") {
    if (!definition.aggregate.field) {
      issues.push("A sum aggregate needs a field to sum.");
    } else {
      const sumField = fieldByKey.get(definition.aggregate.field);
      if (!sumField) {
        issues.push(`Sum field "${definition.aggregate.field}" does not exist.`);
      } else if (!sumField.summable) {
        issues.push(`"${sumField.label}" cannot be summed.`);
      }
    }
  }

  // ----- filter row helpers -----
  function updateFilter(index: number, next: Partial<FilterRow>) {
    setFilterRows((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...next } : row)),
    );
  }

  function changeFilterField(index: number, fieldKey: string) {
    const field = fieldByKey.get(fieldKey);
    if (!field) return;
    updateFilter(index, {
      field: fieldKey,
      operator: field.operators[0],
      value: "",
    });
  }

  function blankFilter(): FilterRow {
    const field = filterableFields[0];
    return {
      field: field?.key ?? "",
      operator: field?.operators[0] ?? "eq",
      value: "",
    };
  }

  function filterValueControl(index: number, row: FilterRow) {
    const field = fieldByKey.get(row.field);
    if (!field) return null;
    const onChange = (
      event: React.ChangeEvent<HTMLInputElement>,
    ) => updateFilter(index, { value: event.target.value });

    if (isNumericKind(field)) {
      return (
        <input
          className={styles.input}
          type="number"
          step="any"
          placeholder={field.kind === "number" ? "0" : "0.00"}
          value={row.value}
          onChange={onChange}
          aria-label="Filter value"
        />
      );
    }
    if (field.kind === "date") {
      return (
        <input
          className={styles.input}
          type="date"
          value={row.value}
          onChange={onChange}
          aria-label="Filter value"
        />
      );
    }
    const placeholders: Partial<Record<FieldDef["kind"], string>> = {
      member: "Member name, e.g. Rakib Tony",
      company: "Company name",
      contact: "Contact name",
      project: "Project name",
      status: "Value, e.g. open",
      datetime: "2026-01-31",
    };
    return (
      <input
        className={styles.input}
        type="text"
        placeholder={placeholders[field.kind] ?? "Value"}
        value={row.value}
        onChange={onChange}
        aria-label="Filter value"
      />
    );
  }

  function filterValueHint(row: FilterRow): string | null {
    const field = fieldByKey.get(row.field);
    if (!field) return null;
    if (row.value.trim() === "") {
      return "No value yet — this filter will match almost nothing until one is set.";
    }
    if (field.kind === "money_cents") {
      return "Amounts are typed in major units and stored as cents.";
    }
    if (
      field.kind === "member" ||
      field.kind === "company" ||
      field.kind === "contact" ||
      field.kind === "project"
    ) {
      return "Matched against the record's display name, not an ID.";
    }
    return null;
  }

  function toggleColumn(key: string, checked: boolean) {
    setSelectedColumns((current) =>
      checked ? [...current, key] : current.filter((k) => k !== key),
    );
  }

  return (
    <form action={saveReport} className={styles.form}>
      <input type="hidden" name="id" value={props.reportId} />
      <input
        type="hidden"
        name="definition"
        value={JSON.stringify(definition)}
      />

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Details</h2>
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
              placeholder="Optional — what question does this report answer?"
            />
          </label>
        </div>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Source &amp; range</h2>
        <p className={styles.panelHint}>
          The data source is fixed when a report is created — changing it
          would invalidate every field below, so create a new report for a
          different source. The range filters on the source&rsquo;s{" "}
          {dateFieldLabel} field.
        </p>
        <label className={styles.field} style={{ maxWidth: 320 }}>
          <span className={styles.label}>Date range</span>
          <select
            className={styles.select}
            value={range}
            onChange={(event) =>
              setRange(event.target.value as ReportRangePreset)
            }
          >
            {props.rangePresets.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Columns</h2>
        <p className={styles.panelHint}>
          Fields shown in rows mode, in catalog order. Leave every box
          unticked and the report shows all fields instead.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px 22px",
          }}
        >
          {fields.map((field) => (
            <label
              key={field.key}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                fontSize: 13,
              }}
            >
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={selectedColumns.includes(field.key)}
                onChange={(event) =>
                  toggleColumn(field.key, event.target.checked)
                }
              />
              {field.label}
              <span className={styles.badge}>{field.kind.replace("_", " ")}</span>
            </label>
          ))}
        </div>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Filters</h2>
        <p className={styles.panelHint}>
          All filters must pass for a record to appear (AND). Relation
          fields — owner, company, contact, project — match on the
          record&rsquo;s display name.
        </p>
        <div className={styles.form}>
          {filterRows.map((row, index) => {
            const field = fieldByKey.get(row.field);
            const hint = filterValueHint(row);
            return (
              <div key={index}>
                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    flexWrap: "wrap",
                    alignItems: "center",
                  }}
                >
                  <div style={{ flex: "1 1 180px" }}>
                    <select
                      className={styles.select}
                      value={row.field}
                      onChange={(event) =>
                        changeFilterField(index, event.target.value)
                      }
                      aria-label="Filter field"
                    >
                      {filterableFields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                      {row.field && !field && (
                        <option value={row.field}>{row.field} (unknown)</option>
                      )}
                    </select>
                  </div>
                  <div style={{ flex: "0 1 170px" }}>
                    <select
                      className={styles.select}
                      value={row.operator}
                      onChange={(event) =>
                        updateFilter(index, { operator: event.target.value })
                      }
                      aria-label="Filter operator"
                    >
                      {(field?.operators ?? []).map((operator) => (
                        <option key={operator} value={operator}>
                          {OPERATOR_LABELS[operator] ?? operator}
                        </option>
                      ))}
                      {field && !field.operators.includes(row.operator as FilterOperator) && (
                        <option value={row.operator}>{row.operator}</option>
                      )}
                    </select>
                  </div>
                  <div style={{ flex: "2 1 220px" }}>
                    {filterValueControl(index, row)}
                  </div>
                  <button
                    type="button"
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                    onClick={() =>
                      setFilterRows((rows) =>
                        rows.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
                {hint && (
                  <p className={styles.panelHint} style={{ margin: "6px 0 0" }}>
                    {hint}
                  </p>
                )}
              </div>
            );
          })}
          <div>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
              onClick={() => setFilterRows((rows) => [...rows, blankFilter()])}
              disabled={filterableFields.length === 0}
            >
              + Add filter
            </button>
          </div>
        </div>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Mode &amp; grouping</h2>
        <p className={styles.panelHint}>
          Rows mode lists every matching record. Grouped mode rolls records
          up by one field and shows a count, or the sum of a numeric field,
          per group.
        </p>
        <div className={styles.form}>
          <label className={styles.field} style={{ maxWidth: 320 }}>
            <span className={styles.label}>Report mode</span>
            <select
              className={styles.select}
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as "rows" | "grouped")
              }
            >
              <option value="rows">Rows — one row per record</option>
              <option value="grouped">Grouped — summarised by a field</option>
            </select>
          </label>
          {mode === "grouped" && (
            <div className={styles.formRow}>
              <label className={styles.field}>
                <span className={styles.label}>Group by</span>
                <select
                  className={styles.select}
                  value={groupBy}
                  onChange={(event) => setGroupBy(event.target.value)}
                >
                  {groupableFields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                  {groupBy && !groupableFields.some((f) => f.key === groupBy) && (
                    <option value={groupBy}>{groupBy} (not groupable)</option>
                  )}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Aggregate</span>
                <select
                  className={styles.select}
                  value={aggFn}
                  onChange={(event) =>
                    setAggFn(event.target.value as "count" | "sum")
                  }
                >
                  <option value="count">Count of records</option>
                  <option value="sum">Sum of a field</option>
                </select>
              </label>
              {aggFn === "sum" && (
                <label className={styles.field}>
                  <span className={styles.label}>Sum field</span>
                  <select
                    className={styles.select}
                    value={aggField}
                    onChange={(event) => setAggField(event.target.value)}
                  >
                    {summableFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                    {aggField && !summableFields.some((f) => f.key === aggField) && (
                      <option value={aggField}>{aggField} (not summable)</option>
                    )}
                  </select>
                </label>
              )}
            </div>
          )}
          {mode === "grouped" && aggFn === "sum" && (
            <p className={styles.panelHint} style={{ margin: 0 }}>
              Sums add amounts exactly as stored — if a group spans several
              currencies they are added together, so group by Currency as
              well when you need a per-currency split. (A report groups by
              one field, so for a clean split, filter to one currency.)
            </p>
          )}
        </div>
      </section>

      <section className={styles.plainSection}>
        <h2 className={styles.plainSectionTitle}>Validation</h2>
        {issues.length === 0 ? (
          <p className={styles.panelHint} style={{ margin: 0 }}>
            This report passes every check and is ready to save. The same
            checks run again on the server before anything is stored.
          </p>
        ) : (
          <>
            <p className={styles.panelHint}>
              Fix these before saving — the server runs the same checks and
              a report that fails them cannot be saved:
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {issues.map((issue, index) => (
                <li
                  key={index}
                  style={{ color: "#B42318", fontSize: 13, marginBottom: 6 }}
                >
                  {issue}
                </li>
              ))}
            </ul>
          </>
        )}
        <div style={{ marginTop: 16 }}>
          <button type="submit" className={styles.btnPrimary}>
            Save report
          </button>
        </div>
      </section>
    </form>
  );
}
