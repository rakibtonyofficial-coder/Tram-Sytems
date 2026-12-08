"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Bell,
  CircleDollarSign,
  Clock,
  Copy,
  FileText,
  Flag,
  FolderPlus,
  GitBranch,
  Hand,
  Hourglass,
  ListTodo,
  Mail,
  Maximize,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  StickyNote,
  Tag,
  Trash2,
  UserPlus,
  Users,
  Zap,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import {
  ACTION_GATES,
  ACTION_MAP,
  ACTIONS,
  CONDITION_FIELDS,
  TRIGGER_MAP,
  isConditionNode,
  type ActionConfigField,
  type ActionDef,
  type AutomationEntity,
  type ConditionFieldDef,
  type WorkflowCondition,
  type WorkflowNode,
} from "@/lib/control/automation-catalog";
import {
  conditionStatusOptions,
  operatorLabel,
  validateWorkflowDefinition,
  type Option,
} from "../../lib";
import { saveWorkflow } from "./actions";
import { setWorkflowStatus } from "../actions";
import SoonBadge from "../../../ui/soon-badge";
import styles from "../../../ui/ui.module.css";
import canvas from "./builder.module.css";

// ---------------------------------------------------------
// Row state: everything is a string while editing. Money is
// typed in major units and converted to integer cents only
// when the definition is serialized into the hidden fields
// (the engine speaks cents — see automation-catalog.ts).
//
// The flow is a tree of NodeRows addressed by paths: a path
// is a list of segments — a number picks a node inside the
// current list, "then"/"else" descends into a condition
// node's branch list. A LIST path ends in a branch segment
// (or is empty for the root list); a NODE path ends in a
// number.
// ---------------------------------------------------------

type ConditionRow = { field: string; operator: string; value: string };

type ActionNodeRow = {
  kind: "action";
  type: string;
  config: Record<string, string>;
};

type ConditionNodeRow = {
  kind: "condition";
  condition: ConditionRow;
  then: NodeRow[];
  else: NodeRow[];
};

type NodeRow = ActionNodeRow | ConditionNodeRow;
type Path = Array<string | number>;

type PanelState =
  | { mode: "none" }
  | { mode: "trigger" }
  | { mode: "node"; path: Path }
  | { mode: "picker"; listPath: Path; index: number };

export type BuilderProps = {
  workflowId: string;
  triggerType: string;
  entity: AutomationEntity;
  status: "draft" | "active" | "paused";
  version: number;
  runCount: number;
  failureCount: number;
  lastRunLabel: string;
  initialName: string;
  initialDescription: string;
  initialFrequency: string;
  initialConditions: WorkflowCondition[];
  initialNodes: WorkflowNode[];
  members: Option[];
  projects: Option[];
  stages: Option[];
};

// ----- tree helpers (immutable) -----

function getList(nodes: NodeRow[], listPath: Path): NodeRow[] {
  if (listPath.length === 0) return nodes;
  const [head, branch, ...rest] = listPath;
  const node = typeof head === "number" ? nodes[head] : undefined;
  if (!node || node.kind !== "condition") return [];
  const child = branch === "else" ? node.else : node.then;
  return getList(child, rest);
}

function updateList(
  nodes: NodeRow[],
  listPath: Path,
  fn: (list: NodeRow[]) => NodeRow[],
): NodeRow[] {
  if (listPath.length === 0) return fn(nodes);
  const [head, branch, ...rest] = listPath;
  return nodes.map((node, index) => {
    if (index !== head || node.kind !== "condition") return node;
    return branch === "else"
      ? { ...node, else: updateList(node.else, rest, fn) }
      : { ...node, then: updateList(node.then, rest, fn) };
  });
}

function getNode(nodes: NodeRow[], path: Path): NodeRow | null {
  if (path.length === 0) return null;
  const list = getList(nodes, path.slice(0, -1));
  const last = path[path.length - 1];
  return typeof last === "number" ? (list[last] ?? null) : null;
}

function updateNode(
  nodes: NodeRow[],
  path: Path,
  fn: (node: NodeRow) => NodeRow,
): NodeRow[] {
  const listPath = path.slice(0, -1);
  const last = path[path.length - 1];
  return updateList(nodes, listPath, (list) =>
    list.map((node, index) => (index === last ? fn(node) : node)),
  );
}

function removeNode(nodes: NodeRow[], path: Path): NodeRow[] {
  const listPath = path.slice(0, -1);
  const last = path[path.length - 1];
  return updateList(nodes, listPath, (list) =>
    list.filter((_, index) => index !== last),
  );
}

function insertNode(
  nodes: NodeRow[],
  listPath: Path,
  index: number,
  node: NodeRow,
): NodeRow[] {
  return updateList(nodes, listPath, (list) => {
    const next = [...list];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, node);
    return next;
  });
}

function cloneRow(node: NodeRow): NodeRow {
  return JSON.parse(JSON.stringify(node)) as NodeRow;
}

function pathKey(path: Path): string {
  return path.join(".");
}

function samePath(a: Path, b: Path): boolean {
  return pathKey(a) === pathKey(b);
}

// ----- stored <-> row conversion -----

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

function conditionRowFromStored(
  entity: AutomationEntity,
  condition: WorkflowCondition,
): ConditionRow {
  const def = fieldDefFor(entity, condition.field);
  return {
    field: condition.field,
    operator: condition.operator,
    value: storedValueToString(
      def?.valueKind === "money" ? "money" : "other",
      condition.value,
    ),
  };
}

function actionRowFromStored(node: {
  type: string;
  config: Record<string, unknown>;
}): ActionNodeRow {
  const def = ACTION_MAP[node.type];
  const config: Record<string, string> = {};
  for (const field of def?.configFields ?? []) {
    const kind =
      field.kind === "money"
        ? "money"
        : field.kind === "number"
          ? "number"
          : "other";
    config[field.key] = storedValueToString(kind, node.config[field.key]);
  }
  // Keep any config keys the catalog no longer describes, so a
  // save never silently drops data.
  for (const [key, value] of Object.entries(node.config)) {
    if (!(key in config)) config[key] = storedValueToString("other", value);
  }
  return { kind: "action", type: node.type, config };
}

function nodeRowFromStoredTree(
  node: WorkflowNode,
  entity: AutomationEntity,
): NodeRow {
  if (isConditionNode(node)) {
    return {
      kind: "condition",
      condition: conditionRowFromStored(entity, node.condition),
      then: node.then.map((child) => nodeRowFromStoredTree(child, entity)),
      else: node.else.map((child) => nodeRowFromStoredTree(child, entity)),
    };
  }
  return actionRowFromStored(node);
}

// ----- serialization (engine units) -----

function serializeCondition(
  entity: AutomationEntity,
  row: ConditionRow,
): WorkflowCondition {
  const def = fieldDefFor(entity, row.field);
  let value: string | number = row.value;
  if (def?.valueKind === "money" && row.value.trim() !== "") {
    const parsed = Number.parseFloat(row.value);
    value = Number.isFinite(parsed) ? Math.round(parsed * 100) : row.value;
  }
  return { field: row.field, operator: row.operator, value };
}

function serializeNodes(
  entity: AutomationEntity,
  rows: NodeRow[],
): WorkflowNode[] {
  return rows.map((row) => {
    if (row.kind === "condition") {
      return {
        type: "condition",
        condition: serializeCondition(entity, row.condition),
        then: serializeNodes(entity, row.then),
        else: serializeNodes(entity, row.else),
      };
    }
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
}

// ----- icons & tints -----

const TINTS = {
  blue: { bg: "rgba(23,92,211,0.10)", fg: "#175CD3" },
  green: { bg: "rgba(18,128,92,0.10)", fg: "#12805C" },
  amber: { bg: "rgba(181,71,8,0.10)", fg: "#B54708" },
  red: { bg: "rgba(201,52,53,0.10)", fg: "#C93435" },
  purple: { bg: "rgba(105,65,198,0.10)", fg: "#6941C6" },
  teal: { bg: "rgba(14,116,144,0.10)", fg: "#0E7490" },
  grey: { bg: "rgba(117,109,104,0.12)", fg: "#756D68" },
} as const;

const ACTION_ICONS: Record<string, { icon: LucideIcon; tint: keyof typeof TINTS }> = {
  create_task: { icon: ListTodo, tint: "blue" },
  add_tag: { icon: Tag, tint: "amber" },
  assign_owner: { icon: UserPlus, tint: "purple" },
  update_contact: { icon: Users, tint: "teal" },
  create_deal: { icon: CircleDollarSign, tint: "green" },
  update_deal: { icon: ArrowLeftRight, tint: "green" },
  create_project: { icon: FolderPlus, tint: "purple" },
  set_project_status: { icon: Flag, tint: "purple" },
  create_notification: { icon: Bell, tint: "amber" },
  add_note: { icon: StickyNote, tint: "grey" },
  generate_invoice_draft: { icon: Receipt, tint: "teal" },
  send_email: { icon: Mail, tint: "green" },
  wait: { icon: Hourglass, tint: "grey" },
};

const TRIGGER_ICONS: Record<string, LucideIcon> = {
  contact_created: UserPlus,
  lead_created: UserPlus,
  deal_created: CircleDollarSign,
  deal_stage_changed: ArrowLeftRight,
  deal_won: CircleDollarSign,
  deal_lost: CircleDollarSign,
  task_created: ListTodo,
  task_completed: ListTodo,
  project_created: FolderPlus,
  project_status_changed: Flag,
  invoice_created: Receipt,
  payment_received: Receipt,
  invoice_overdue: Receipt,
  task_deadline: Clock,
  scheduled: Clock,
};

/** Merge tokens the engine's template renderer understands,
 *  per trigger entity — the same tokens every other text
 *  field in the app accepts. */
const MERGE_TOKENS: Record<AutomationEntity, string[]> = {
  contact: ["{name}", "{email}", "{company}"],
  deal: ["{name}", "{email}", "{company}", "{amount}", "{stage}"],
  invoice: ["{name}", "{email}", "{company}", "{amount}", "{due_date}"],
  task: ["{name}", "{due_date}"],
  project: ["{name}", "{due_date}"],
  none: [],
};

// ---------------------------------------------------------
// Main builder component
// ---------------------------------------------------------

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

  const [tab, setTab] = useState<"builder" | "settings">("builder");
  const [name, setName] = useState(props.initialName);
  const [description, setDescription] = useState(props.initialDescription);
  const [frequency, setFrequency] = useState(
    props.initialFrequency === "weekly" ? "weekly" : "daily",
  );
  const [conditions, setConditions] = useState<ConditionRow[]>(() =>
    props.initialConditions.map((condition) =>
      conditionRowFromStored(entity, condition),
    ),
  );
  const [nodes, setNodes] = useState<NodeRow[]>(() =>
    props.initialNodes.map((node) => nodeRowFromStoredTree(node, entity)),
  );
  const [panel, setPanel] = useState<PanelState>({ mode: "none" });
  const [zoom, setZoom] = useState(1);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const serializedConditions = useMemo(
    () => conditions.map((row) => serializeCondition(entity, row)),
    [conditions, entity],
  );
  const serializedNodes = useMemo(
    () => serializeNodes(entity, nodes),
    [nodes, entity],
  );
  const validationErrors = useMemo(
    () =>
      validateWorkflowDefinition({
        entity,
        conditions: serializedConditions,
        actions: serializedNodes,
      }),
    [entity, serializedConditions, serializedNodes],
  );

  const selectedNode =
    panel.mode === "node" ? getNode(nodes, panel.path) : null;

  // ----- option label lookups (card summaries) -----
  const memberLabel = (id: string) =>
    props.members.find((member) => member.id === id)?.label ?? id;
  const projectLabel = (id: string) =>
    props.projects.find((project) => project.id === id)?.label ?? id;
  const stageLabel = (id: string) =>
    props.stages.find((stage) => stage.id === id)?.label ?? id;

  function conditionValueLabel(row: ConditionRow): string {
    const def = fieldDefFor(entity, row.field);
    if (!def) return row.value;
    const statusOptions = conditionStatusOptions(entity, row.field);
    if (statusOptions) {
      return (
        statusOptions.find((option) => option.value === row.value)?.label ??
        row.value
      );
    }
    switch (def.valueKind) {
      case "member":
        return memberLabel(row.value);
      case "stage":
        return stageLabel(row.value);
      case "project":
        return projectLabel(row.value);
      case "money":
        return row.value ? `${row.value}` : "—";
      default:
        return row.value || "—";
    }
  }

  function conditionSummary(row: ConditionRow): string {
    const def = fieldDefFor(entity, row.field);
    if (!def) return "Condition not configured";
    return `${def.label} ${operatorLabel(row.operator)} ${conditionValueLabel(row)}`;
  }

  function actionSummary(row: ActionNodeRow): string {
    const config = row.config;
    const pick = (key: string) => (config[key] ?? "").trim();
    switch (row.type) {
      case "create_task":
        return pick("title")
          ? `Task: “${pick("title")}”`
          : "Creates a follow-up task";
      case "add_tag":
        return pick("tag_name") ? `Tag: ${pick("tag_name")}` : "No tag set";
      case "assign_owner":
        return pick("member_id")
          ? `Assign to ${memberLabel(pick("member_id"))}`
          : "No member chosen";
      case "update_contact": {
        const parts: string[] = [];
        if (pick("lead_status")) parts.push(`lead status → ${pick("lead_status")}`);
        if (pick("lifecycle_stage"))
          parts.push(`lifecycle → ${pick("lifecycle_stage")}`);
        return parts.length > 0 ? parts.join(" · ") : "Nothing set to update";
      }
      case "create_deal":
        return pick("title") ? `Deal: “${pick("title")}”` : "Creates a deal";
      case "update_deal": {
        const parts: string[] = [];
        if (pick("stage_id")) parts.push(`stage → ${stageLabel(pick("stage_id"))}`);
        if (pick("priority")) parts.push(`priority → ${pick("priority")}`);
        return parts.length > 0 ? parts.join(" · ") : "Nothing set to update";
      }
      case "create_project":
        return pick("name") ? `Project: “${pick("name")}”` : "Creates a project";
      case "set_project_status":
        return pick("status") ? `Status → ${pick("status")}` : "No status chosen";
      case "create_notification":
        return pick("title") ? `“${pick("title")}”` : "No title set";
      case "add_note":
        return pick("text")
          ? `“${pick("text").slice(0, 80)}${pick("text").length > 80 ? "…" : ""}”`
          : "No note text";
      case "generate_invoice_draft":
        return pick("amount_cents")
          ? `Draft invoice for ${pick("amount_cents")}`
          : "Draft invoice for the record's amount";
      case "send_email":
        return pick("subject")
          ? `Subject: “${pick("subject")}”`
          : "No subject set";
      case "wait":
        return pick("amount")
          ? `Wait ${pick("amount")} ${pick("unit") || "days"}`
          : "No duration set";
      default:
        return "Unknown action — skipped when the workflow runs";
    }
  }

  function triggerSummary(): string {
    if (props.triggerType === "scheduled") {
      return `Runs ${frequency} — fires from the automation sweep (no background worker yet)`;
    }
    const filterCount = conditions.length;
    return filterCount > 0
      ? `${filterCount} trigger filter${filterCount === 1 ? "" : "s"} must pass`
      : (trigger?.description ?? "");
  }

  // ----- node operations -----

  function openPicker(listPath: Path, index: number) {
    setPanel({ mode: "picker", listPath, index });
    setOpenMenu(null);
  }

  function insertFromPicker(kind: "condition" | string) {
    if (panel.mode !== "picker") return;
    const node: NodeRow =
      kind === "condition"
        ? { kind: "condition", condition: blankCondition(props), then: [], else: [] }
        : { kind: "action", type: kind, config: {} };
    const next = insertNode(nodes, panel.listPath, panel.index, node);
    setNodes(next);
    setPanel({
      mode: "node",
      path: [...panel.listPath, panel.index],
    });
  }

  function deleteNode(path: Path) {
    setNodes((current) => removeNode(current, path));
    setPanel({ mode: "none" });
    setOpenMenu(null);
  }

  function duplicateNode(path: Path) {
    const node = getNode(nodes, path);
    if (!node) return;
    const listPath = path.slice(0, -1);
    const index = Number(path[path.length - 1]);
    setNodes((current) =>
      insertNode(current, listPath, index + 1, cloneRow(node)),
    );
    setOpenMenu(null);
  }

  function updateActionAt(path: Path, fn: (row: ActionNodeRow) => ActionNodeRow) {
    setNodes((current) =>
      updateNode(current, path, (node) =>
        node.kind === "action" ? fn(node) : node,
      ),
    );
  }

  function updateConditionAt(
    path: Path,
    fn: (row: ConditionRow) => ConditionRow,
  ) {
    setNodes((current) =>
      updateNode(current, path, (node) =>
        node.kind === "condition"
          ? { ...node, condition: fn(node.condition) }
          : node,
      ),
    );
  }

  // ----- condition controls (shared by trigger filters and
  // condition nodes; value + onChange are parameterized) -----

  function conditionValueControl(
    row: ConditionRow,
    onChange: (value: string) => void,
  ) {
    const def = fieldDefFor(entity, row.field);
    if (!def) return null;
    const statusOptions = conditionStatusOptions(entity, row.field);
    const selectProps = {
      className: styles.select,
      value: row.value,
      onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
        onChange(event.target.value),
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
            onChange={(event) => onChange(event.target.value)}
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
            onChange={(event) => onChange(event.target.value)}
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
            onChange={(event) => onChange(event.target.value)}
            aria-label="Condition value"
          />
        );
    }
  }

  function conditionEditor(
    row: ConditionRow,
    onChange: (next: ConditionRow) => void,
  ) {
    const def = fieldDefFor(entity, row.field);
    return (
      <div className={styles.form}>
        <label className={styles.field}>
          <span className={styles.label}>Field</span>
          <select
            className={styles.select}
            value={row.field}
            onChange={(event) => {
              const nextDef = fieldDefFor(entity, event.target.value);
              if (!nextDef) return;
              onChange({
                field: nextDef.field,
                operator: nextDef.operators[0],
                value: defaultConditionValue(entity, nextDef, props),
              });
            }}
            aria-label="Condition field"
          >
            {conditionFields.map((fieldDef) => (
              <option key={fieldDef.field} value={fieldDef.field}>
                {fieldDef.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Operator</span>
          <select
            className={styles.select}
            value={row.operator}
            onChange={(event) =>
              onChange({ ...row, operator: event.target.value })
            }
            aria-label="Condition operator"
          >
            {(def?.operators ?? []).map((operator) => (
              <option key={operator} value={operator}>
                {operatorLabel(operator)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Value</span>
          {conditionValueControl(row, (value) => onChange({ ...row, value }))}
        </label>
      </div>
    );
  }

  // ----- action config controls -----

  function configControl(
    row: ActionNodeRow,
    field: ActionConfigField,
    onChange: (key: string, value: string) => void,
  ) {
    const value = row.config[field.key] ?? "";
    const onSelect = (event: React.ChangeEvent<HTMLSelectElement>) =>
      onChange(field.key, event.target.value);
    const onInput = (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => onChange(field.key, event.target.value);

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

  // ----- canvas rendering -----

  function InsertPoint({
    listPath,
    index,
  }: {
    listPath: Path;
    index: number;
  }) {
    return (
      <div className={canvas.connectorWrap}>
        <div className={canvas.connectorLine} />
        <button
          type="button"
          className={canvas.plusBtn}
          aria-label="Add a step here"
          onClick={() => openPicker(listPath, index)}
        >
          <Plus size={13} />
        </button>
      </div>
    );
  }

  function PlainConnector() {
    return (
      <div className={canvas.connectorWrap} style={{ height: 22 }}>
        <div className={canvas.connectorLine} />
      </div>
    );
  }

  function NodeMenu({ path }: { path: Path }) {
    const key = pathKey(path);
    const open = openMenu === key;
    return (
      <span
        className={canvas.nodeMenuWrap}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={canvas.nodeMenuBtn}
          aria-label="Step options"
          onClick={() => setOpenMenu(open ? null : key)}
        >
          <MoreHorizontal size={16} />
        </button>
        {open && (
          <span className={canvas.nodeMenu}>
            <button
              type="button"
              onClick={() => {
                setPanel({ mode: "node", path });
                setOpenMenu(null);
              }}
            >
              <Pencil size={13} /> Edit
            </button>
            <button type="button" onClick={() => duplicateNode(path)}>
              <Copy size={13} /> Duplicate
            </button>
            <button
              type="button"
              className={canvas.menuDanger}
              onClick={() => deleteNode(path)}
            >
              <Trash2 size={13} /> Delete
            </button>
          </span>
        )}
      </span>
    );
  }

  function renderFlow(listPath: Path, list: NodeRow[]) {
    return (
      <>
        {list.map((node, index) => (
          <Fragment key={index}>
            <InsertPoint listPath={listPath} index={index} />
            {renderNode([...listPath, index], node)}
          </Fragment>
        ))}
        <InsertPoint listPath={listPath} index={list.length} />
      </>
    );
  }

  function renderNode(path: Path, node: NodeRow) {
    const selected =
      panel.mode === "node" && samePath(panel.path, path);

    if (node.kind === "condition") {
      return (
        <Fragment key={pathKey(path)}>
          <div
            className={`${canvas.node} ${selected ? canvas.nodeSelected : ""}`}
            onClick={() => setPanel({ mode: "node", path })}
          >
            <div className={canvas.nodeHead}>
              <span
                className={canvas.nodeIcon}
                style={{ background: TINTS.purple.bg, color: TINTS.purple.fg }}
              >
                <GitBranch size={17} />
              </span>
              <span className={canvas.nodeTitle}>If / Else</span>
              <NodeMenu path={path} />
            </div>
            <div className={canvas.nodeSummary}>
              {conditionSummary(node.condition)}
            </div>
            <div className={canvas.nodeFooter}>
              <span>
                Yes: {node.then.length} step{node.then.length === 1 ? "" : "s"}
              </span>
              <span>
                No: {node.else.length} step{node.else.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
          <PlainConnector />
          <div className={canvas.branchRow}>
            <div className={canvas.branch}>
              <span className={`${canvas.branchLabel} ${canvas.branchYes}`}>
                YES — condition met
              </span>
              {renderFlow([...path, "then"], node.then)}
              <span className={canvas.branchEnd}>End of branch</span>
            </div>
            <div className={canvas.branch}>
              <span className={`${canvas.branchLabel} ${canvas.branchNo}`}>
                NO — otherwise
              </span>
              {renderFlow([...path, "else"], node.else)}
              <span className={canvas.branchEnd}>End of branch</span>
            </div>
          </div>
          <PlainConnector />
        </Fragment>
      );
    }

    const def: ActionDef | undefined = ACTION_MAP[node.type];
    const meta = ACTION_ICONS[node.type] ?? { icon: Zap, tint: "grey" as const };
    const Icon = meta.icon;
    const tint = TINTS[meta.tint];
    const gate = ACTION_GATES[node.type];

    return (
      <div
        key={pathKey(path)}
        className={`${canvas.node} ${selected ? canvas.nodeSelected : ""}`}
        onClick={() => setPanel({ mode: "node", path })}
      >
        <div className={canvas.nodeHead}>
          <span
            className={canvas.nodeIcon}
            style={{ background: tint.bg, color: tint.fg }}
          >
            <Icon size={17} />
          </span>
          <span className={canvas.nodeTitle}>{def?.label ?? node.type}</span>
          {gate && <SoonBadge />}
          <NodeMenu path={path} />
        </div>
        <div className={canvas.nodeSummary}>{actionSummary(node)}</div>
      </div>
    );
  }

  // ----- right panel -----

  function renderPicker() {
    return (
      <>
        <h3 className={canvas.panelTitle}>
          <Plus size={16} /> Add a step
        </h3>
        <p className={canvas.panelHint}>
          The step is inserted at the + you clicked. You can configure it
          right after adding it.
        </p>
        <p className={canvas.pickerGroup}>Actions</p>
        {actionDefs.map((def) => {
          const meta = ACTION_ICONS[def.type] ?? {
            icon: Zap,
            tint: "grey" as const,
          };
          const Icon = meta.icon;
          const tint = TINTS[meta.tint];
          return (
            <button
              key={def.type}
              type="button"
              className={canvas.pickerItem}
              onClick={() => insertFromPicker(def.type)}
            >
              <span
                className={canvas.nodeIcon}
                style={{ background: tint.bg, color: tint.fg }}
              >
                <Icon size={16} />
              </span>
              <span style={{ flex: "1 1 auto" }}>{def.label}</span>
              {ACTION_GATES[def.type] && <SoonBadge />}
            </button>
          );
        })}
        <p className={canvas.pickerGroup}>Flow control</p>
        <button
          type="button"
          className={canvas.pickerItem}
          disabled={entity === "none"}
          onClick={() => insertFromPicker("condition")}
        >
          <span
            className={canvas.nodeIcon}
            style={{ background: TINTS.purple.bg, color: TINTS.purple.fg }}
          >
            <GitBranch size={16} />
          </span>
          <span style={{ flex: "1 1 auto" }}>If / Else condition</span>
        </button>
        {entity === "none" && (
          <p className={canvas.panelHint}>
            Scheduled workflows have no record to check a condition against,
            so conditions are not available here.
          </p>
        )}
        <button
          type="button"
          className={`${styles.btnGhost} ${styles.btnSmall}`}
          onClick={() => setPanel({ mode: "none" })}
        >
          Cancel
        </button>
      </>
    );
  }

  function renderTriggerPanel() {
    return (
      <>
        <h3 className={canvas.panelTitle}>
          <Zap size={16} /> Trigger — {trigger?.label ?? props.triggerType}
        </h3>
        <p className={canvas.panelHint}>
          {trigger?.description ??
            "The event that starts this workflow. The trigger is fixed after creation."}
        </p>
        {props.triggerType === "scheduled" ? (
          <label className={styles.field}>
            <span className={styles.label}>Run frequency</span>
            <select
              className={styles.select}
              value={frequency}
              onChange={(event) => setFrequency(event.target.value)}
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
        ) : (
          <p className={canvas.panelHint}>
            The trigger cannot be changed — create a new workflow if you need
            a different starting event.
          </p>
        )}
        <h3 className={canvas.panelTitle} style={{ marginTop: 6 }}>
          Trigger filters
        </h3>
        {entity === "none" ? (
          <p className={canvas.panelHint}>
            No filters for scheduled workflows — there is no record to check
            them against. The workflow runs whenever its schedule comes due
            in a sweep.
          </p>
        ) : conditionFields.length === 0 ? (
          <p className={canvas.panelHint}>
            No condition fields are available for this trigger.
          </p>
        ) : (
          <>
            <p className={canvas.panelHint}>
              All filters must pass for the workflow to run (AND). Leave
              empty to run for every matching event.
            </p>
            {conditions.map((row, index) => (
              <div
                key={index}
                style={{
                  borderTop: "1px solid var(--tc-border)",
                  paddingTop: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                {conditionEditor(row, (next) =>
                  setConditions((rows) =>
                    rows.map((r, i) => (i === index ? next : r)),
                  ),
                )}
                <div>
                  <button
                    type="button"
                    className={`${styles.btnDanger} ${styles.btnSmall}`}
                    onClick={() =>
                      setConditions((rows) =>
                        rows.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Remove filter
                  </button>
                </div>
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
                + Add filter
              </button>
            </div>
          </>
        )}
      </>
    );
  }

  function renderNodePanel(path: Path, node: NodeRow) {
    if (node.kind === "condition") {
      return (
        <>
          <h3 className={canvas.panelTitle}>
            <GitBranch size={16} /> If / Else
          </h3>
          <p className={canvas.panelHint}>
            When the workflow reaches this step, the condition is checked
            against the record that triggered the run. Steps in the Yes
            branch run when it is true; steps in the No branch run when it
            is not. The flow rejoins after the branches.
          </p>
          {conditionEditor(node.condition, (next) =>
            updateConditionAt(path, () => next),
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
              onClick={() => duplicateNode(path)}
            >
              Duplicate
            </button>
            <button
              type="button"
              className={`${styles.btnDanger} ${styles.btnSmall}`}
              onClick={() => deleteNode(path)}
            >
              Delete step
            </button>
          </div>
        </>
      );
    }

    const def: ActionDef | undefined = ACTION_MAP[node.type];
    const gate = ACTION_GATES[node.type];
    const setConfig = (key: string, value: string) =>
      updateActionAt(path, (row) => ({
        ...row,
        config: { ...row.config, [key]: value },
      }));

    return (
      <>
        <h3 className={canvas.panelTitle}>
          {def?.label ?? node.type}
        </h3>
        {gate === "Needs email provider" && (
          <div className={canvas.gateNote}>
            <Mail size={15} style={{ flex: "none", marginTop: 1 }} />
            <span>
              No email provider is connected yet. You can design this step
              now — when the workflow runs, the step is recorded as skipped
              with the reason “Email provider not connected”. Nothing is
              sent.
            </span>
          </div>
        )}
        {gate === "Needs background runner" && (
          <div className={canvas.gateNote}>
            <Hourglass size={15} style={{ flex: "none", marginTop: 1 }} />
            <span>
              The background runner is not connected yet. You can design
              this step now — when the workflow runs, it is recorded as
              skipped instead of delaying the steps after it.
            </span>
          </div>
        )}
        <label className={styles.field}>
          <span className={styles.label}>Action</span>
          <select
            className={styles.select}
            value={node.type}
            onChange={(event) =>
              updateActionAt(path, () => ({
                kind: "action",
                type: event.target.value,
                config: {},
              }))
            }
            aria-label="Action type"
          >
            {actionDefs.map((actionDef) => (
              <option key={actionDef.type} value={actionDef.type}>
                {actionDef.label}
              </option>
            ))}
            {!def && <option value={node.type}>{node.type} (unknown)</option>}
          </select>
        </label>

        {def ? (
          def.configFields.length > 0 ? (
            <div className={styles.form}>
              {def.configFields.map((field) => (
                <label key={field.key} className={styles.field}>
                  <span className={styles.label}>
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  {configControl(node, field, setConfig)}
                </label>
              ))}
            </div>
          ) : (
            <p className={canvas.panelHint}>This step needs no settings.</p>
          )
        ) : (
          <p className={canvas.panelHint}>
            This action type is not in the catalog anymore — it will be
            skipped when the workflow runs. Remove it or pick another
            action.
          </p>
        )}

        {node.type === "send_email" && MERGE_TOKENS[entity].length > 0 && (
          <div>
            <span className={styles.label}>Insert into the body</span>
            <div className={canvas.tokenRow} style={{ marginTop: 6 }}>
              {MERGE_TOKENS[entity].map((token) => (
                <button
                  key={token}
                  type="button"
                  className={canvas.tokenChip}
                  onClick={() =>
                    setConfig(
                      "body",
                      `${node.config.body ?? ""}${node.config.body ? " " : ""}${token}`,
                    )
                  }
                >
                  {token}
                </button>
              ))}
            </div>
            <p className={canvas.panelHint} style={{ marginTop: 6 }}>
              Merge fields are filled in from the record that triggered the
              run. To: leave the To field blank to email the record&rsquo;s
              own email address.
            </p>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`${styles.btnGhost} ${styles.btnSmall}`}
            onClick={() => duplicateNode(path)}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={`${styles.btnDanger} ${styles.btnSmall}`}
            onClick={() => deleteNode(path)}
          >
            Delete step
          </button>
        </div>
      </>
    );
  }

  function renderPanel() {
    if (panel.mode === "picker") return renderPicker();
    if (panel.mode === "trigger") return renderTriggerPanel();
    if (panel.mode === "node") {
      if (!selectedNode) {
        return (
          <p className={canvas.panelHint}>
            This step no longer exists — it may have been deleted.
          </p>
        );
      }
      return renderNodePanel(panel.path, selectedNode);
    }
    return (
      <>
        <h3 className={canvas.panelTitle}>
          <FileText size={16} /> Workflow
        </h3>
        <p className={canvas.panelHint}>
          Click the trigger or any step on the canvas to edit it. Use the +
          buttons on the line to insert a step there, and the ⋯ menu on a
          step to duplicate or delete it. Text fields can use placeholders:{" "}
          {"{name}"}, {"{company}"}, {"{amount}"}, {"{stage}"}, {"{email}"},{" "}
          {"{due_date}"} — filled in from the record that triggered the run.
        </p>
        <p className={canvas.panelHint}>
          {props.runCount} run{props.runCount === 1 ? "" : "s"} ·{" "}
          {props.failureCount} failure{props.failureCount === 1 ? "" : "s"} ·
          last run {props.lastRunLabel}
        </p>
        <h3 className={canvas.panelTitle} style={{ marginTop: 6 }}>
          Validation
        </h3>
        {validationErrors.length === 0 ? (
          <p className={canvas.panelHint}>
            This workflow passes every check and is ready to save.
            {entity === "none"
              ? ""
              : " Saving an active workflow bumps its version."}
          </p>
        ) : (
          <ul className={canvas.errorList}>
            {validationErrors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        )}
      </>
    );
  }

  // ----- main render -----

  const isActive = props.status === "active";
  const TriggerIcon = TRIGGER_ICONS[props.triggerType] ?? Zap;
  const triggerSelected = panel.mode === "trigger";

  return (
    <div className={canvas.shell}>
      <div className={canvas.topbar}>
        <div className={canvas.topRow}>
          <Link
            href="/control/automation/workflows"
            className={canvas.backLink}
          >
            ← Workflows list
          </Link>
          <span className={canvas.wfName}>{name || "Untitled workflow"}</span>
          <div className={canvas.topActions}>
            <span className={styles.badge}>Version {props.version}</span>
            <a
              href="#test-workflow"
              className={`${styles.btnGhost} ${styles.btnSmall}`}
            >
              Test workflow
            </a>
            <form action={setWorkflowStatus} className={canvas.toggleForm}>
              <input type="hidden" name="id" value={props.workflowId} />
              <input
                type="hidden"
                name="status"
                value={isActive ? "paused" : "active"}
              />
              <input type="hidden" name="from" value="builder" />
              <span>Draft</span>
              <button
                type="submit"
                className={`${canvas.switch} ${isActive ? canvas.switchOn : ""}`}
                role="switch"
                aria-checked={isActive}
                aria-label="Publish workflow"
              >
                <span className={canvas.switchKnob} />
              </button>
              <span>Publish</span>
              <span className={styles.cellMuted}>({props.status})</span>
            </form>
            <button
              type="submit"
              form="workflow-builder-form"
              className={styles.btnPrimary}
            >
              Save workflow
            </button>
          </div>
        </div>
        <div className={canvas.tabRow}>
          <button
            type="button"
            className={`${canvas.tab} ${tab === "builder" ? canvas.tabActive : ""}`}
            onClick={() => setTab("builder")}
          >
            Builder
          </button>
          <button
            type="button"
            className={`${canvas.tab} ${tab === "settings" ? canvas.tabActive : ""}`}
            onClick={() => setTab("settings")}
          >
            Settings
            {validationErrors.length > 0 && (
              <span className={canvas.tabError}>{validationErrors.length}</span>
            )}
          </button>
          <Link
            className={canvas.tab}
            href={`/control/automation/logs?workflow=${props.workflowId}`}
          >
            Execution logs
          </Link>
        </div>
      </div>

      <form id="workflow-builder-form" action={saveWorkflow}>
        <input type="hidden" name="id" value={props.workflowId} />
        <input
          type="hidden"
          name="conditions"
          value={JSON.stringify(serializedConditions)}
        />
        <input
          type="hidden"
          name="actions"
          value={JSON.stringify(serializedNodes)}
        />
        <input type="hidden" name="frequency" value={frequency} />

        <div style={{ display: tab === "builder" ? undefined : "none" }}>
          <div className={canvas.layout}>
            <div className={canvas.canvasWrap}>
              <div className={canvas.canvasScroll}>
                <div className={canvas.canvasBg}>
                  <div
                    className={canvas.flow}
                    style={{ transform: `scale(${zoom})` }}
                  >
                    <div className={canvas.triggerRow}>
                      <div
                        className={`${canvas.node} ${triggerSelected ? canvas.nodeSelected : ""}`}
                        onClick={() => setPanel({ mode: "trigger" })}
                      >
                        <div className={canvas.nodeHead}>
                          <span
                            className={canvas.nodeIcon}
                            style={{
                              background: TINTS.blue.bg,
                              color: TINTS.blue.fg,
                            }}
                          >
                            <TriggerIcon size={17} />
                          </span>
                          <span className={canvas.nodeTitle}>
                            {trigger?.label ?? props.triggerType}
                          </span>
                          <span className={styles.badge}>Trigger</span>
                        </div>
                        <div className={canvas.nodeSummary}>
                          {triggerSummary()}
                        </div>
                        <div className={canvas.nodeFooter}>
                          <span>
                            {conditions.length} filter
                            {conditions.length === 1 ? "" : "s"}
                          </span>
                          <Link
                            href={`/control/automation/logs?workflow=${props.workflowId}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            View runs
                          </Link>
                        </div>
                      </div>
                      <div className={canvas.dashedCard}>
                        <span className={canvas.dashedTitle}>
                          <Plus size={15} /> Add new trigger
                        </span>
                        <span className={canvas.dashedNote}>
                          One trigger per workflow — it is chosen when the
                          workflow is created.
                        </span>
                        <SoonBadge />
                      </div>
                    </div>
                    {renderFlow([], nodes)}
                    <span className={canvas.endPill}>END</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className={canvas.canvasAdd}
                onClick={() => openPicker([], nodes.length)}
              >
                <Plus size={15} /> Add
              </button>
              <div className={canvas.zoomBar}>
                <button
                  type="button"
                  className={canvas.zoomBtn}
                  title="Reset zoom"
                  aria-label="Reset zoom"
                  onClick={() => setZoom(1)}
                >
                  <Hand size={15} />
                </button>
                <button
                  type="button"
                  className={canvas.zoomBtn}
                  title="Zoom in"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))
                  }
                >
                  <ZoomIn size={15} />
                </button>
                <span className={canvas.zoomLabel}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className={canvas.zoomBtn}
                  title="Zoom out"
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))
                  }
                >
                  <Minus size={15} />
                </button>
                <button
                  type="button"
                  className={canvas.zoomBtn}
                  title="Fit (100%)"
                  aria-label="Fit to 100 percent"
                  onClick={() => setZoom(1)}
                >
                  <Maximize size={15} />
                </button>
              </div>
            </div>
            <aside className={canvas.panel}>{renderPanel()}</aside>
          </div>
        </div>

        <div
          style={{
            display: tab === "settings" ? "flex" : "none",
            flexDirection: "column",
            gap: 14,
          }}
        >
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
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Description</span>
                <textarea
                  className={styles.textarea}
                  name="description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Optional — what does this workflow do, in one line?"
                />
              </label>
            </div>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Workflow info</h2>
            <div className={styles.form}>
              <p className={styles.panelHint} style={{ margin: 0 }}>
                Trigger: {trigger?.label ?? props.triggerType} · Status:{" "}
                {props.status} · Version {props.version}
              </p>
              <p className={styles.panelHint} style={{ margin: 0 }}>
                {props.runCount} run{props.runCount === 1 ? "" : "s"} ·{" "}
                {props.failureCount} failure
                {props.failureCount === 1 ? "" : "s"} · last run{" "}
                {props.lastRunLabel}. Full history is in the{" "}
                <Link
                  href={`/control/automation/logs?workflow=${props.workflowId}`}
                >
                  execution logs
                </Link>
                .
              </p>
              <p className={styles.panelHint} style={{ margin: 0 }}>
                Publishing uses the Draft / Publish switch in the builder
                header: Publish activates the workflow, switching back pauses
                it. A workflow only runs while it is active.
              </p>
            </div>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Validation</h2>
            {validationErrors.length === 0 ? (
              <p className={styles.panelHint} style={{ margin: 0 }}>
                This workflow passes every check and is ready to save.
                {entity === "none"
                  ? ""
                  : " Saving an active workflow bumps its version."}
              </p>
            ) : (
              <>
                <p className={styles.panelHint}>
                  Fix these before saving — the same checks run again on the
                  server, and a workflow that fails them cannot be saved:
                </p>
                <ul className={canvas.errorList}>
                  {validationErrors.map((error, index) => (
                    <li key={index}>{error}</li>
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
        </div>
      </form>
    </div>
  );
}
