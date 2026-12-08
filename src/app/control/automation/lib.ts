// Shared helpers for the Automation UI (spec Module 08).
// Pure parsing/label/validation helpers live next to the
// server-side data loaders; the loaders take the Supabase
// client as a parameter, so this module never creates one
// itself and stays safe to import from client components
// for its pure parts.

import {
  ACTION_MAP,
  CONDITION_FIELDS,
  TRIGGER_MAP,
  isConditionNode,
  type AutomationEntity,
  type WorkflowCondition,
  type WorkflowNode,
} from "@/lib/control/automation-catalog";
import type { createClient } from "@/lib/supabase/server";
import ui from "../ui/ui.module.css";

export type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// ---------------------------------------------------------
// Row types (the Supabase client is untyped in this app)
// ---------------------------------------------------------

export type WorkflowStatus = "draft" | "active" | "paused";

export type WorkflowRow = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  trigger_type: string;
  trigger_config: Record<string, unknown>;
  conditions: WorkflowCondition[];
  actions: WorkflowNode[];
  status: WorkflowStatus;
  version: number;
  run_count: number;
  failure_count: number;
  last_run_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type ExecutionStep = {
  type: string;
  status: "success" | "failed" | "skipped" | string;
  detail: string;
  /** Node path in the definition tree (branching runs only). */
  path?: string;
};

export type ExecutionRow = {
  id: string;
  workflow_id: string;
  workflow_name: string;
  workflow_version: number;
  trigger_type: string;
  entity_type: string | null;
  entity_id: string | null;
  entity_label: string | null;
  status: string;
  steps: ExecutionStep[];
  error: string | null;
  duration_ms: number | null;
  created_at: string;
};

export type Option = { id: string; label: string };

export type BuilderOptions = {
  members: Option[];
  projects: Option[];
  stages: Option[];
};

// ---------------------------------------------------------
// Defensive JSONB parsing (mirrors the engine's own rules)
// ---------------------------------------------------------

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseConditions(raw: unknown): WorkflowCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      field: typeof item.field === "string" ? item.field : "",
      operator: typeof item.operator === "string" ? item.operator : "eq",
      value:
        typeof item.value === "string" || typeof item.value === "number"
          ? item.value
          : null,
    }));
}

function parseCondition(raw: unknown): WorkflowCondition {
  const record = asRecord(raw);
  return {
    field: typeof record?.field === "string" ? record.field : "",
    operator: typeof record?.operator === "string" ? record.operator : "eq",
    value:
      typeof record?.value === "string" || typeof record?.value === "number"
        ? record.value
        : null,
  };
}

/** Parses the stored `actions` JSONB into a node tree.
 *  Backward compatible: flat action lists saved before
 *  branching parse into plain action nodes, unchanged. A row
 *  becomes a condition node only when it has type
 *  "condition" AND a condition object — the same rule the
 *  engine's parser uses, so UI and engine always agree. */
export function parseNodes(raw: unknown): WorkflowNode[] {
  if (!Array.isArray(raw)) return [];
  const nodes: WorkflowNode[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    if (!record) continue;
    const type = typeof record.type === "string" ? record.type : "unknown";
    if (type === "condition" && asRecord(record.condition)) {
      nodes.push({
        type: "condition",
        condition: parseCondition(record.condition),
        then: parseNodes(record.then),
        else: parseNodes(record.else),
      });
    } else {
      nodes.push({ type, config: asRecord(record.config) ?? {} });
    }
  }
  return nodes;
}

/** Total number of executable action nodes in a tree
 *  (condition nodes themselves are not steps). */
export function countActionNodes(nodes: WorkflowNode[]): number {
  let count = 0;
  for (const node of nodes) {
    if (isConditionNode(node)) {
      count += countActionNodes(node.then) + countActionNodes(node.else);
    } else {
      count += 1;
    }
  }
  return count;
}

export function parseTriggerConfig(raw: unknown): Record<string, unknown> {
  return asRecord(raw) ?? {};
}

export function parseSteps(raw: unknown): ExecutionStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRecord(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => ({
      type: typeof item.type === "string" ? item.type : "unknown",
      status: typeof item.status === "string" ? item.status : "skipped",
      detail: typeof item.detail === "string" ? item.detail : "",
      ...(typeof item.path === "string" ? { path: item.path } : {}),
    }));
}

export function toWorkflowRow(row: Record<string, unknown>): WorkflowRow {
  return {
    id: String(row.id ?? ""),
    workspace_id: String(row.workspace_id ?? ""),
    name: typeof row.name === "string" ? row.name : "Untitled workflow",
    description: typeof row.description === "string" ? row.description : null,
    trigger_type: typeof row.trigger_type === "string" ? row.trigger_type : "",
    trigger_config: parseTriggerConfig(row.trigger_config),
    conditions: parseConditions(row.conditions),
    actions: parseNodes(row.actions),
    status:
      row.status === "active" || row.status === "paused" ? row.status : "draft",
    version: Number(row.version ?? 1) || 1,
    run_count: Number(row.run_count ?? 0) || 0,
    failure_count: Number(row.failure_count ?? 0) || 0,
    last_run_at: typeof row.last_run_at === "string" ? row.last_run_at : null,
    created_by: String(row.created_by ?? ""),
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
  };
}

export function toExecutionRow(row: Record<string, unknown>): ExecutionRow {
  return {
    id: String(row.id ?? ""),
    workflow_id: String(row.workflow_id ?? ""),
    workflow_name:
      typeof row.workflow_name === "string" ? row.workflow_name : "Workflow",
    workflow_version: Number(row.workflow_version ?? 1) || 1,
    trigger_type: typeof row.trigger_type === "string" ? row.trigger_type : "",
    entity_type: typeof row.entity_type === "string" ? row.entity_type : null,
    entity_id: typeof row.entity_id === "string" ? row.entity_id : null,
    entity_label:
      typeof row.entity_label === "string" ? row.entity_label : null,
    status: typeof row.status === "string" ? row.status : "skipped",
    steps: parseSteps(row.steps),
    error: typeof row.error === "string" ? row.error : null,
    duration_ms:
      typeof row.duration_ms === "number" ? row.duration_ms : null,
    created_at: typeof row.created_at === "string" ? row.created_at : "",
  };
}

// ---------------------------------------------------------
// Labels, badges, formatting
// ---------------------------------------------------------

export function triggerLabel(type: string): string {
  return TRIGGER_MAP[type]?.label ?? type;
}

export function triggerEntity(type: string): AutomationEntity {
  return TRIGGER_MAP[type]?.entity ?? "none";
}

export function actionLabel(type: string): string {
  if (type === "conditions") return "Conditions check";
  if (type === "condition") return "If / Else";
  if (type === "retry") return "Retry";
  if (type === "engine") return "Engine";
  return ACTION_MAP[type]?.label ?? type;
}

export const OPERATOR_LABELS: Record<string, string> = {
  eq: "is",
  neq: "is not",
  gte: "is at least",
  lte: "is at most",
  has_tag: "has tag",
};

export function operatorLabel(operator: string): string {
  return OPERATOR_LABELS[operator] ?? operator;
}

/** Option lists for condition fields whose valueKind is
 *  "status" (or the task priority, which the catalog types as
 *  free text but is really a fixed set). Keyed by field name —
 *  "status" is disambiguated by entity. */
export function conditionStatusOptions(
  entity: AutomationEntity,
  field: string,
): Array<{ value: string; label: string }> | null {
  if (field === "priority" && entity === "task") {
    return [
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
      { value: "urgent", label: "Urgent" },
    ];
  }
  if (field === "lead_status") {
    return [
      { value: "new", label: "New" },
      { value: "contacted", label: "Contacted" },
      { value: "qualified", label: "Qualified" },
      { value: "unqualified", label: "Unqualified" },
      { value: "nurturing", label: "Nurturing" },
      { value: "converted", label: "Converted" },
      { value: "lost", label: "Lost" },
    ];
  }
  if (field === "lifecycle_stage") {
    return [
      { value: "lead", label: "Lead" },
      { value: "prospect", label: "Prospect" },
      { value: "customer", label: "Customer" },
      { value: "partner", label: "Partner" },
      { value: "inactive", label: "Inactive" },
    ];
  }
  if (field === "status" && entity === "project") {
    return [
      { value: "planning", label: "Planning" },
      { value: "not_started", label: "Not started" },
      { value: "active", label: "Active" },
      { value: "on_hold", label: "On hold" },
      { value: "at_risk", label: "At risk" },
      { value: "completed", label: "Completed" },
      { value: "cancelled", label: "Cancelled" },
      { value: "archived", label: "Archived" },
    ];
  }
  if (field === "status" && entity === "invoice") {
    return [
      { value: "draft", label: "Draft" },
      { value: "sent", label: "Sent" },
      { value: "paid", label: "Paid" },
      { value: "overdue", label: "Overdue" },
      { value: "void", label: "Void" },
    ];
  }
  return null;
}

export function workflowStatusBadge(status: string): string {
  switch (status) {
    case "active":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "paused":
      return `${ui.badge} ${ui.badgeAmber}`;
    default:
      return ui.badge;
  }
}

export function executionStatusBadge(status: string): string {
  switch (status) {
    case "success":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "partial":
      return `${ui.badge} ${ui.badgeAmber}`;
    case "failed":
      return `${ui.badge} ${ui.badgeRed}`;
    case "test":
      return `${ui.badge} ${ui.badgePurple}`;
    default:
      return ui.badge;
  }
}

export function stepStatusBadge(status: string): string {
  switch (status) {
    case "success":
      return `${ui.badge} ${ui.badgeGreen}`;
    case "failed":
      return `${ui.badge} ${ui.badgeRed}`;
    default:
      return ui.badge;
  }
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function workflowListPath(): string {
  return "/control/automation/workflows";
}

export function workflowBuilderPath(id: string): string {
  return `/control/automation/workflows/${id}`;
}

export const NOT_LIVE_MESSAGE =
  "The automation tables are not live on Supabase yet. Run the automation " +
  "migration (supabase/migrations/20261207005000_automation.sql) in the " +
  "Supabase SQL Editor, then reload this page.";

// ---------------------------------------------------------
// Validation — shared by the builder (live, client-side)
// and the save action (server-side, authoritative). Values
// must already be in engine units: money as integer cents.
// ---------------------------------------------------------

function configValue(config: Record<string, unknown>, key: string): unknown {
  return config[key];
}

function isBlank(value: unknown): boolean {
  return (
    value == null || (typeof value === "string" && value.trim().length === 0)
  );
}

function validateCondition(
  condition: WorkflowCondition,
  entity: AutomationEntity,
  label: string,
  errors: string[],
): void {
  const fieldDefs = CONDITION_FIELDS[entity] ?? [];
  const def = fieldDefs.find((field) => field.field === condition.field);
  if (!def) {
    errors.push(
      `${label}: “${condition.field || "(no field)"}” is not a condition field for this trigger.`,
    );
    return;
  }
  if (!def.operators.includes(condition.operator)) {
    errors.push(
      `${label} (${def.label}): operator “${condition.operator}” is not supported for this field.`,
    );
  }
  if (isBlank(condition.value)) {
    errors.push(`${label} (${def.label}): a value is required.`);
  } else if (def.valueKind === "money") {
    if (typeof condition.value !== "number" || !(condition.value >= 0)) {
      errors.push(
        `${label} (${def.label}): enter a valid amount (0 or more).`,
      );
    }
  }
}

const MAX_CONDITION_DEPTH = 10;

/** Validates a node list recursively, returning the number
 *  of executable action nodes found. `where` is the human
 *  path used in error messages ("Step 2", "Step 2 → Yes
 *  branch step 1", …). */
function validateNodes(
  nodes: WorkflowNode[],
  entity: AutomationEntity,
  where: (index: number) => string,
  depth: number,
  errors: string[],
): number {
  let actionCount = 0;

  nodes.forEach((node, index) => {
    const here = where(index);

    if (isConditionNode(node)) {
      if (entity === "none") {
        errors.push(
          `${here} (If / Else): conditions need a record to check, and scheduled workflows have none. Remove this step.`,
        );
      } else {
        validateCondition(node.condition, entity, `${here} (If / Else)`, errors);
      }
      if (depth >= MAX_CONDITION_DEPTH) {
        errors.push(
          `${here} (If / Else): conditions are nested too deeply (max ${MAX_CONDITION_DEPTH} levels).`,
        );
        return;
      }
      actionCount += validateNodes(
        node.then,
        entity,
        (i) => `${here} → Yes branch step ${i + 1}`,
        depth + 1,
        errors,
      );
      actionCount += validateNodes(
        node.else,
        entity,
        (i) => `${here} → No branch step ${i + 1}`,
        depth + 1,
        errors,
      );
      return;
    }

    actionCount += 1;
    const action = node;
    const def = ACTION_MAP[action.type];
    if (!def) {
      errors.push(`${here}: unknown action type “${action.type}”.`);
      return;
    }
    const label = `${here} (${def.label})`;
    if (!def.appliesTo.includes(entity)) {
      errors.push(
        `${label}: this action does not apply to ${entity === "none" ? "scheduled" : entity} triggers.`,
      );
    }
    for (const field of def.configFields) {
      const value = configValue(action.config, field.key);
      if (field.required && isBlank(value)) {
        errors.push(`${label}: “${field.label}” is required.`);
      }
      if (!isBlank(value) && field.kind === "money") {
        if (typeof value !== "number" || !(value >= 0)) {
          errors.push(`${label}: “${field.label}” must be a valid amount.`);
        }
      }
      if (!isBlank(value) && field.kind === "number") {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
          errors.push(`${label}: “${field.label}” must be a number (0 or more).`);
        }
      }
    }

    if (action.type === "create_task") {
      // The engine resolves the project from the config, or from
      // the triggering record when the record itself is a
      // project or belongs to one (tasks). Contacts, deals,
      // invoices and scheduled runs have no guaranteed project.
      const projectId = configValue(action.config, "project_id");
      const recordProvidesProject = entity === "project" || entity === "task";
      if (isBlank(projectId) && !recordProvidesProject) {
        errors.push(
          `${label}: choose a project for the task — the triggering record does not guarantee one.`,
        );
      }
    }
    if (action.type === "create_notification") {
      const target = configValue(action.config, "target");
      if (target === "specific_member" && isBlank(configValue(action.config, "member_id"))) {
        errors.push(
          `${label}: choose which member to notify, or change “Notify” to the record's owner / all admins.`,
        );
      }
    }
    if (action.type === "update_contact") {
      if (
        isBlank(configValue(action.config, "lead_status")) &&
        isBlank(configValue(action.config, "lifecycle_stage"))
      ) {
        errors.push(
          `${label}: choose a lead status or a lifecycle stage to set — otherwise this step changes nothing.`,
        );
      }
    }
    if (action.type === "update_deal") {
      if (
        isBlank(configValue(action.config, "stage_id")) &&
        isBlank(configValue(action.config, "priority"))
      ) {
        errors.push(
          `${label}: choose a stage or a priority to set — otherwise this step changes nothing.`,
        );
      }
    }
    if (action.type === "generate_invoice_draft" && entity === "contact") {
      const amount = configValue(action.config, "amount_cents");
      if (typeof amount !== "number" || !(amount > 0)) {
        errors.push(
          `${label}: enter an amount — a contact has no deal value for the engine to fall back to.`,
        );
      }
    }
    if (action.type === "wait") {
      // Blank/invalid amounts are already flagged by the
      // generic field checks above; here we only catch a
      // well-formed but meaningless zero wait and bad units.
      const amount = configValue(action.config, "amount");
      if (typeof amount === "number" && amount === 0) {
        errors.push(`${label}: enter how long to wait (more than 0).`);
      }
      const unit = configValue(action.config, "unit");
      if (
        !isBlank(unit) &&
        unit !== "minutes" &&
        unit !== "hours" &&
        unit !== "days"
      ) {
        errors.push(`${label}: choose a unit — minutes, hours or days.`);
      }
    }
  });

  return actionCount;
}

export function validateWorkflowDefinition(input: {
  entity: AutomationEntity;
  conditions: WorkflowCondition[];
  actions: WorkflowNode[];
}): string[] {
  const errors: string[] = [];
  const { entity, conditions, actions } = input;

  conditions.forEach((condition, index) => {
    validateCondition(condition, entity, `Condition ${index + 1}`, errors);
  });

  const actionCount = validateNodes(
    actions,
    entity,
    (index) => `Step ${index + 1}`,
    0,
    errors,
  );

  if (actionCount === 0) {
    errors.push(
      "Add at least one action — a workflow with no actions does nothing when it runs.",
    );
  }

  return errors;
}

/** Structural equality for the version-bump rule: compares the
 *  parts of a workflow definition that affect execution. */
export function definitionChanged(
  a: {
    name: string;
    description: string | null;
    trigger_config: Record<string, unknown>;
    conditions: WorkflowCondition[];
    actions: WorkflowNode[];
  },
  b: {
    name: string;
    description: string | null;
    trigger_config: Record<string, unknown>;
    conditions: WorkflowCondition[];
    actions: WorkflowNode[];
  },
): boolean {
  return (
    JSON.stringify({
      name: a.name,
      description: a.description ?? null,
      trigger_config: a.trigger_config,
      conditions: a.conditions,
      actions: a.actions,
    }) !==
    JSON.stringify({
      name: b.name,
      description: b.description ?? null,
      trigger_config: b.trigger_config,
      conditions: b.conditions,
      actions: b.actions,
    })
  );
}

// ---------------------------------------------------------
// Server-side data loaders
// ---------------------------------------------------------

export async function loadBuilderOptions(
  supabase: SupabaseServerClient,
  workspaceId: string,
): Promise<BuilderOptions> {
  const [{ data: memberRows }, { data: projectRows }, { data: pipelineRows }, { data: stageRows }] =
    await Promise.all([
      supabase
        .from("workspace_members")
        .select("user_id, role")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
        .limit(200),
      supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .limit(200),
      supabase
        .from("pipelines")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: true })
        .limit(50),
      supabase
        .from("pipeline_stages")
        .select("id, name, pipeline_id, position")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .limit(500),
    ]);

  const members = (memberRows ?? []) as Array<{
    user_id: string;
    role: string;
  }>;

  const names = new Map<string, string>();
  if (members.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in(
        "id",
        members.map((member) => member.user_id),
      );
    for (const profile of (profileRows ?? []) as Array<{
      id: string;
      full_name: string | null;
    }>) {
      if (profile.full_name) names.set(profile.id, profile.full_name);
    }
  }

  const pipelineNames = new Map<string, string>();
  for (const pipeline of (pipelineRows ?? []) as Array<{
    id: string;
    name: string;
  }>) {
    pipelineNames.set(pipeline.id, pipeline.name);
  }

  return {
    members: members.map((member) => ({
      id: member.user_id,
      label: `${names.get(member.user_id) ?? "Unnamed member"} (${member.role})`,
    })),
    projects: ((projectRows ?? []) as Array<{ id: string; name: string }>).map(
      (project) => ({ id: project.id, label: project.name }),
    ),
    stages: (
      (stageRows ?? []) as Array<{
        id: string;
        name: string;
        pipeline_id: string;
      }>
    ).map((stage) => ({
      id: stage.id,
      label: `${pipelineNames.get(stage.pipeline_id) ?? "Pipeline"} — ${stage.name}`,
    })),
  };
}

function contactLabel(row: {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}): string {
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ");
  if (name) return row.email ? `${name} (${row.email})` : name;
  return row.email ?? "Unnamed contact";
}

/** Recent records of the trigger's entity type, for the
 *  builder's test panel. Empty for scheduled workflows. */
export async function loadRecentEntities(
  supabase: SupabaseServerClient,
  workspaceId: string,
  entity: AutomationEntity,
): Promise<Option[]> {
  switch (entity) {
    case "contact": {
      const { data } = await supabase
        .from("contacts")
        .select("id, first_name, last_name, email")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20);
      return (
        (data ?? []) as Array<{
          id: string;
          first_name: string | null;
          last_name: string | null;
          email: string | null;
        }>
      ).map((row) => ({ id: row.id, label: contactLabel(row) }));
    }
    case "deal": {
      const { data } = await supabase
        .from("deals")
        .select("id, title")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20);
      return ((data ?? []) as Array<{ id: string; title: string }>).map(
        (row) => ({ id: row.id, label: row.title }),
      );
    }
    case "task": {
      const { data } = await supabase
        .from("tasks")
        .select("id, title")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20);
      return ((data ?? []) as Array<{ id: string; title: string }>).map(
        (row) => ({ id: row.id, label: row.title }),
      );
    }
    case "project": {
      const { data } = await supabase
        .from("projects")
        .select("id, name")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20);
      return ((data ?? []) as Array<{ id: string; name: string }>).map(
        (row) => ({ id: row.id, label: row.name }),
      );
    }
    case "invoice": {
      const { data } = await supabase
        .from("invoices")
        .select("id, number")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(20);
      return ((data ?? []) as Array<{ id: string; number: string }>).map(
        (row) => ({ id: row.id, label: `Invoice ${row.number}` }),
      );
    }
    default:
      return [];
  }
}
