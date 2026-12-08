// =========================================================
// BRAND YOU BRAIN — AUTOMATION ENGINE (spec Module 08)
// Server-only. Executes the rule-based workflows stored in
// automation_workflows: app actions call emitAutomationEvent()
// after a business write succeeds; the engine claims an
// execution row (idempotency), evaluates conditions against a
// fresh snapshot of the record, runs the actions in order and
// logs every step to automation_executions.
//
// Design rules (mirroring notify.ts):
// - NEVER throws into the caller. Automations are a side
//   channel: a broken workflow must not break the CRM action
//   that emitted the event. Every public function swallows
//   its own errors.
// - Loop prevention: events emitted with source "automation"
//   are dropped immediately. Writes performed BY actions in
//   this file never emit events at all, so an automation can
//   never trigger another automation.
// - Money is integer cents inside the engine. The deals table
//   stores `value` in major units, so deal snapshots convert
//   (value × 100) and create_deal converts back.
// - Assignment columns differ per table (verified against the
//   migrations): contacts/deals/tasks use `assigned_to`,
//   projects use `manager_id`, invoices have no owner column.
// =========================================================

import type { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/control/notify";
import { computeInvoiceTotals, formatMoney } from "@/lib/control/invoicing";
import {
  TRIGGER_MAP,
  isConditionNode,
  type AutomationEntity,
  type TriggerType,
  type WorkflowAction,
  type WorkflowCondition,
  type WorkflowNode,
} from "@/lib/control/automation-catalog";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type Row = Record<string, unknown>;

export type AutomationStep = {
  type: string;
  status: "success" | "failed" | "skipped";
  detail: string;
  /** Position of the node in the definition tree, e.g. "2" or
   *  "2.then.0". Lets retries re-run exactly the failed nodes
   *  even inside condition branches. Absent on steps written
   *  before branching existed (flat runs: the step's index in
   *  the array is its path). */
  path?: string;
};

export type EmitResult = {
  matched: number;
  executed: number;
  skipped: number;
};

export type SweepResult = {
  overdueChecked: number;
  deadlinesChecked: number;
  scheduledRun: number;
};

export type RetryResult = {
  retried: number;
  succeeded: number;
};

export type TestResult = {
  status: "test";
  steps: AutomationStep[];
};

// ---------------------------------------------------------
// Small row helpers (the Supabase client here is untyped, so
// rows arrive as plain records).
// ---------------------------------------------------------

function asRow(value: unknown): Row | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : null;
}

function str(row: Row | null, key: string): string | null {
  const value = row?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function configString(
  config: Record<string, unknown>,
  key: string,
): string | null {
  const value = config[key];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function configNumber(
  config: Record<string, unknown>,
  key: string,
): number | null {
  const value = config[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function todayDateString(offsetDays = 0): string {
  const date = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}

// Same stage-name → deal-status rule as the pipeline board and
// the lead conversion (stage literally named "Won"/"Lost").
function statusForStageName(stageName: string): "open" | "won" | "lost" {
  const normalized = stageName.trim().toLowerCase();
  if (normalized === "won") return "won";
  if (normalized === "lost") return "lost";
  return "open";
}

// ---------------------------------------------------------
// Entity snapshots
// ---------------------------------------------------------

type EntityType = Exclude<AutomationEntity, "none">;

type EntitySnapshot = {
  entityType: EntityType;
  entityId: string;
  row: Row;
  label: string;
  name: string | null;
  email: string | null;
  companyId: string | null;
  companyName: string | null;
  contactId: string | null;
  amountCents: number | null;
  currency: string | null;
  stageName: string | null;
  dueDate: string | null;
  ownerId: string | null;
  projectId: string | null;
  tagNames: string[];
  tagIds: string[];
  link: string;
};

async function lookupName(
  supabase: SupabaseServerClient,
  table: "companies" | "contacts" | "pipeline_stages" | "projects",
  workspaceId: string,
  id: string | null,
  columns: string,
): Promise<Row | null> {
  if (!id) return null;
  const { data } = await supabase
    .from(table)
    .select(columns)
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();
  return asRow(data);
}

function contactDisplayName(row: Row | null): string | null {
  if (!row) return null;
  const name = [str(row, "first_name"), str(row, "last_name")]
    .filter(Boolean)
    .join(" ");
  return name.length > 0 ? name : null;
}

async function loadSnapshot(
  supabase: SupabaseServerClient,
  workspaceId: string,
  entityType: EntityType,
  entityId: string,
): Promise<EntitySnapshot | null> {
  const tableByType: Record<EntityType, string> = {
    contact: "contacts",
    deal: "deals",
    task: "tasks",
    project: "projects",
    invoice: "invoices",
  };

  const { data, error } = await supabase
    .from(tableByType[entityType])
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("id", entityId)
    .maybeSingle();

  const row = asRow(data);
  if (error || !row) return null;

  const base: EntitySnapshot = {
    entityType,
    entityId,
    row,
    label: entityId,
    name: null,
    email: null,
    companyId: str(row, "company_id"),
    companyName: null,
    contactId: null,
    amountCents: null,
    currency: null,
    stageName: null,
    dueDate: null,
    ownerId: null,
    projectId: null,
    tagNames: [],
    tagIds: [],
    link: "/control/dashboard",
  };

  if (base.companyId) {
    const company = await lookupName(
      supabase,
      "companies",
      workspaceId,
      base.companyId,
      "id, name",
    );
    base.companyName = str(company, "name");
  }

  switch (entityType) {
    case "contact": {
      base.name = contactDisplayName(row);
      base.label = base.name ?? "Contact";
      base.email = str(row, "email");
      base.contactId = entityId;
      base.ownerId = str(row, "assigned_to");
      base.link = `/control/crm/contacts/${entityId}`;

      const { data: tagLinks } = await supabase
        .from("contact_tags")
        .select("tag_id")
        .eq("workspace_id", workspaceId)
        .eq("contact_id", entityId);
      const tagIds = (Array.isArray(tagLinks) ? tagLinks : [])
        .map((link) => str(asRow(link), "tag_id"))
        .filter((id): id is string => Boolean(id));
      base.tagIds = tagIds;
      if (tagIds.length > 0) {
        const { data: tags } = await supabase
          .from("tags")
          .select("id, name")
          .eq("workspace_id", workspaceId)
          .in("id", tagIds);
        base.tagNames = (Array.isArray(tags) ? tags : [])
          .map((tag) => str(asRow(tag), "name"))
          .filter((name): name is string => Boolean(name));
      }
      break;
    }
    case "deal": {
      base.label = str(row, "title") ?? "Deal";
      base.name = base.label;
      base.contactId = str(row, "contact_id");
      base.ownerId = str(row, "assigned_to");
      base.dueDate = str(row, "expected_close_date");
      base.currency = str(row, "currency");
      const value = Number(row.value ?? 0);
      base.amountCents = Number.isFinite(value)
        ? Math.round(value * 100)
        : null;

      const stage = await lookupName(
        supabase,
        "pipeline_stages",
        workspaceId,
        str(row, "stage_id"),
        "id, name",
      );
      base.stageName = str(stage, "name");

      if (base.contactId) {
        const contact = await lookupName(
          supabase,
          "contacts",
          workspaceId,
          base.contactId,
          "id, first_name, last_name, email",
        );
        base.name = contactDisplayName(contact) ?? base.label;
        base.email = str(contact, "email");
      }
      base.link = `/control/pipeline/${entityId}`;
      break;
    }
    case "task": {
      base.label = str(row, "title") ?? "Task";
      base.name = base.label;
      base.ownerId = str(row, "assigned_to");
      base.projectId = str(row, "project_id");
      base.dueDate = str(row, "due_date");
      base.link = base.projectId
        ? `/control/projects/${base.projectId}/tasks/${entityId}`
        : "/control/tasks";
      break;
    }
    case "project": {
      base.label = str(row, "name") ?? "Project";
      base.name = base.label;
      base.projectId = entityId;
      base.dueDate = str(row, "due_date");
      // Projects have no general owner column; the manager is
      // the closest equivalent, falling back to the creator.
      base.ownerId = str(row, "manager_id") ?? str(row, "created_by");
      base.link = `/control/projects/${entityId}`;
      break;
    }
    case "invoice": {
      const number = str(row, "number");
      base.label = number ? `Invoice ${number}` : "Invoice";
      base.contactId = str(row, "contact_id");
      base.ownerId = str(row, "created_by");
      base.projectId = str(row, "project_id");
      base.dueDate = str(row, "due_date");
      base.currency = str(row, "currency");

      const { data: items } = await supabase
        .from("invoice_items")
        .select("quantity, unit_price_cents")
        .eq("workspace_id", workspaceId)
        .eq("invoice_id", entityId);
      const totals = computeInvoiceTotals(
        (Array.isArray(items) ? items : []).map((item) => {
          const itemRow = asRow(item);
          return {
            quantity: Number(itemRow?.quantity ?? 0),
            unit_price_cents: Number(itemRow?.unit_price_cents ?? 0),
          };
        }),
        Number(row.tax_rate ?? 0),
        0,
      );
      base.amountCents = totals.totalCents;

      if (base.contactId) {
        const contact = await lookupName(
          supabase,
          "contacts",
          workspaceId,
          base.contactId,
          "id, first_name, last_name, email",
        );
        base.name = contactDisplayName(contact);
        base.email = str(contact, "email");
      }
      base.name = base.name ?? base.companyName ?? base.label;
      base.link = `/control/invoices/${entityId}`;
      break;
    }
  }

  return base;
}

// ---------------------------------------------------------
// Template rendering — {name} {company} {amount} {stage}
// {email} {due_date}. Known placeholders with no value render
// as empty; unknown placeholders are left untouched.
// ---------------------------------------------------------

function renderTemplate(
  template: string,
  snapshot: EntitySnapshot | null,
): string {
  const values: Record<string, string | null> = {
    name: snapshot?.name ?? snapshot?.label ?? null,
    company: snapshot?.companyName ?? null,
    amount:
      snapshot?.amountCents != null
        ? formatMoney(snapshot.amountCents, snapshot.currency ?? "BDT")
        : null,
    stage: snapshot?.stageName ?? null,
    email: snapshot?.email ?? null,
    due_date: snapshot?.dueDate ?? null,
  };

  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? (values[key] ?? "") : match,
  );
}

// ---------------------------------------------------------
// Conditions (all must pass — AND)
// ---------------------------------------------------------

function conditionActual(
  condition: WorkflowCondition,
  snapshot: EntitySnapshot,
): string | number | string[] | null {
  const row = snapshot.row;
  switch (snapshot.entityType) {
    case "contact":
      switch (condition.field) {
        case "tag":
          return snapshot.tagNames;
        case "lead_status":
          return str(row, "lead_status");
        case "lifecycle_stage":
          return str(row, "lifecycle_stage");
        case "source":
          return str(row, "source");
        case "owner":
          return str(row, "assigned_to");
      }
      break;
    case "deal":
      switch (condition.field) {
        case "value":
          return snapshot.amountCents;
        case "stage":
          return str(row, "stage_id");
        case "owner":
          return str(row, "assigned_to");
      }
      break;
    case "task":
      switch (condition.field) {
        case "priority":
          return str(row, "priority");
        case "project":
          return str(row, "project_id");
        case "assignee":
          return str(row, "assigned_to");
      }
      break;
    case "project":
      if (condition.field === "status") return str(row, "status");
      break;
    case "invoice":
      switch (condition.field) {
        case "amount":
          return snapshot.amountCents;
        case "status":
          return str(row, "status");
      }
      break;
  }
  return null;
}

function evaluateConditions(
  conditions: WorkflowCondition[],
  snapshot: EntitySnapshot | null,
): { passed: boolean; failures: string[] } {
  if (conditions.length === 0) return { passed: true, failures: [] };
  if (!snapshot) {
    return {
      passed: false,
      failures: ["Conditions need a record, and this trigger has none"],
    };
  }

  const failures: string[] = [];

  for (const condition of conditions) {
    const actual = conditionActual(condition, snapshot);
    const expected = condition.value;
    let ok = false;

    switch (condition.operator) {
      case "has_tag": {
        const wanted = String(expected ?? "").trim().toLowerCase();
        ok =
          Array.isArray(actual) &&
          actual.some((tag) => tag.trim().toLowerCase() === wanted);
        break;
      }
      case "eq":
        ok = actual != null && String(actual) === String(expected ?? "");
        break;
      case "neq":
        ok = actual == null || String(actual) !== String(expected ?? "");
        break;
      case "gte":
        ok =
          typeof actual === "number" &&
          Number.isFinite(Number(expected)) &&
          actual >= Number(expected);
        break;
      case "lte":
        ok =
          typeof actual === "number" &&
          Number.isFinite(Number(expected)) &&
          actual <= Number(expected);
        break;
      default:
        ok = false;
    }

    if (!ok) {
      failures.push(
        `${condition.field} ${condition.operator} ${JSON.stringify(expected)} (actual: ${JSON.stringify(actual)})`,
      );
    }
  }

  return { passed: failures.length === 0, failures };
}

// ---------------------------------------------------------
// Action executors. Each returns a step and never throws —
// the dispatcher also wraps them, belt and braces.
// ---------------------------------------------------------

type ActionContext = {
  workspaceId: string;
  userId: string;
  snapshot: EntitySnapshot | null;
};

function step(
  type: string,
  status: AutomationStep["status"],
  detail: string,
): AutomationStep {
  return { type, status, detail };
}

function resolveContactId(snapshot: EntitySnapshot | null): string | null {
  if (!snapshot) return null;
  if (snapshot.entityType === "contact") return snapshot.entityId;
  return snapshot.contactId;
}

async function isWorkspaceMember(
  supabase: SupabaseServerClient,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

async function execCreateTask(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;

  let projectId = configString(config, "project_id");
  if (!projectId && snapshot) {
    if (snapshot.entityType === "project") projectId = snapshot.entityId;
    else projectId = snapshot.projectId;
  }
  if (!projectId) {
    return step(
      "create_task",
      "failed",
      "No project configured, and the triggering record has no project to add the task to",
    );
  }

  const project = await lookupName(
    supabase,
    "projects",
    ctx.workspaceId,
    projectId,
    "id, name",
  );
  if (!project) {
    return step("create_task", "failed", "The configured project was not found in this workspace");
  }

  const title =
    renderTemplate(configString(config, "title") ?? "", snapshot).trim() ||
    `Follow up: ${snapshot?.name ?? snapshot?.label ?? "record"}`;
  const assignee =
    configString(config, "assignee_id") ?? snapshot?.ownerId ?? ctx.userId;
  const dueDays = configNumber(config, "due_days");
  const priorityRaw = configString(config, "priority");
  const priority = ["low", "medium", "high", "urgent"].includes(
    priorityRaw ?? "",
  )
    ? (priorityRaw as string)
    : "medium";

  const { error } = await supabase.from("tasks").insert({
    workspace_id: ctx.workspaceId,
    project_id: projectId,
    title,
    status: "todo",
    priority,
    assigned_to: assignee,
    due_date: dueDays != null ? todayDateString(Math.max(0, Math.floor(dueDays))) : null,
    created_by: ctx.userId,
  });

  if (error) return step("create_task", "failed", errorMessage(error));
  return step(
    "create_task",
    "success",
    `Task created in ${str(project, "name") ?? "project"}: “${title}”`,
  );
}

async function execAddTag(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const contactId = resolveContactId(ctx.snapshot);
  if (!contactId) {
    return step("add_tag", "skipped", "No contact linked to this record");
  }

  const tagName =
    configString(config, "tag_name") ??
    configString(config, "tag") ??
    configString(config, "name");
  if (!tagName) {
    return step("add_tag", "failed", "No tag name configured on this step");
  }

  // Tag names are unique per workspace (case-insensitive) — the
  // same find-or-create the CRM contact page uses.
  const { data: existing } = await supabase
    .from("tags")
    .select("id")
    .eq("workspace_id", ctx.workspaceId)
    .ilike("name", tagName)
    .maybeSingle();

  let tagId = str(asRow(existing), "id");

  if (!tagId) {
    const { data: created, error } = await supabase
      .from("tags")
      .insert({
        workspace_id: ctx.workspaceId,
        name: tagName,
        color: "purple",
        created_by: ctx.userId,
      })
      .select("id")
      .single();

    if (error || !created) {
      const { data: raced } = await supabase
        .from("tags")
        .select("id")
        .eq("workspace_id", ctx.workspaceId)
        .ilike("name", tagName)
        .maybeSingle();
      tagId = str(asRow(raced), "id");
      if (!tagId) {
        return step("add_tag", "failed", error ? errorMessage(error) : "Tag could not be created");
      }
    } else {
      tagId = str(asRow(created), "id");
    }
  }

  const { error: linkError } = await supabase.from("contact_tags").upsert(
    {
      workspace_id: ctx.workspaceId,
      contact_id: contactId,
      tag_id: tagId,
    },
    { onConflict: "contact_id,tag_id", ignoreDuplicates: true },
  );

  if (linkError) return step("add_tag", "failed", errorMessage(linkError));
  return step("add_tag", "success", `Tag “${tagName}” added to the contact`);
}

async function execAssignOwner(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (!snapshot) {
    return step("assign_owner", "skipped", "No record to assign");
  }
  if (snapshot.entityType === "invoice") {
    return step(
      "assign_owner",
      "skipped",
      "Invoices have no owner field to assign",
    );
  }

  const memberId = configString(config, "member_id");
  if (!memberId) {
    return step("assign_owner", "failed", "No team member configured on this step");
  }
  if (!(await isWorkspaceMember(supabase, ctx.workspaceId, memberId))) {
    return step("assign_owner", "failed", "The configured user is not a member of this workspace");
  }

  // Assignment column per table (see header note).
  const column =
    snapshot.entityType === "project" ? "manager_id" : "assigned_to";
  const table = {
    contact: "contacts",
    deal: "deals",
    task: "tasks",
    project: "projects",
  }[snapshot.entityType];

  const { error } = await supabase
    .from(table)
    .update({ [column]: memberId })
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", snapshot.entityId);

  if (error) return step("assign_owner", "failed", errorMessage(error));
  return step("assign_owner", "success", `Owner assigned on ${snapshot.label}`);
}

const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "unqualified",
  "nurturing",
  "converted",
  "lost",
];
const LIFECYCLE_STAGES = ["lead", "prospect", "customer", "partner", "inactive"];

async function execUpdateContact(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const contactId = resolveContactId(ctx.snapshot);
  if (!contactId) {
    return step("update_contact", "skipped", "No contact linked to this record");
  }

  const update: Record<string, unknown> = {};
  const leadStatus = configString(config, "lead_status");
  if (leadStatus) {
    if (!LEAD_STATUSES.includes(leadStatus)) {
      return step("update_contact", "failed", `Unknown lead status “${leadStatus}”`);
    }
    update.lead_status = leadStatus;
  }
  const lifecycleStage = configString(config, "lifecycle_stage");
  if (lifecycleStage) {
    if (!LIFECYCLE_STAGES.includes(lifecycleStage)) {
      return step("update_contact", "failed", `Unknown lifecycle stage “${lifecycleStage}”`);
    }
    update.lifecycle_stage = lifecycleStage;
  }
  if (Object.keys(update).length === 0) {
    return step("update_contact", "failed", "Nothing configured to update on this step");
  }

  const { error } = await supabase
    .from("contacts")
    .update(update)
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", contactId);

  if (error) return step("update_contact", "failed", errorMessage(error));
  const parts = Object.entries(update).map(([key, value]) => `${key} → ${String(value)}`);
  return step("update_contact", "success", `Contact updated (${parts.join(", ")})`);
}

async function execCreateDeal(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (!snapshot || snapshot.entityType !== "contact") {
    return step("create_deal", "skipped", "Only contact and lead triggers can create deals");
  }

  // Default pipeline first, otherwise the earliest — the same
  // approach as convertLead in the CRM leads actions.
  const { data: pipeline } = await supabase
    .from("pipelines")
    .select("id")
    .eq("workspace_id", ctx.workspaceId)
    .order("is_default", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const pipelineId = str(asRow(pipeline), "id");
  if (!pipelineId) {
    return step("create_deal", "failed", "No sales pipeline exists in this workspace");
  }

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, name")
    .eq("workspace_id", ctx.workspaceId)
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  const stageRow = asRow(stage);
  const stageId = str(stageRow, "id");
  if (!stageId) {
    return step("create_deal", "failed", "The default pipeline has no stages");
  }

  const title =
    renderTemplate(configString(config, "title") ?? "", snapshot).trim() ||
    `${snapshot.name ?? "Lead"} — Deal`;
  const amountCents = configNumber(config, "amount_cents") ?? 0;

  const { error } = await supabase.from("deals").insert({
    workspace_id: ctx.workspaceId,
    pipeline_id: pipelineId,
    stage_id: stageId,
    contact_id: snapshot.entityId,
    company_id: snapshot.companyId,
    title,
    // Deals store major units; the engine speaks cents.
    value: Math.max(0, amountCents) / 100,
    status: statusForStageName(str(stageRow, "name") ?? ""),
    assigned_to: str(snapshot.row, "assigned_to"),
    description: "Created by automation",
    created_by: ctx.userId,
  });

  if (error) return step("create_deal", "failed", errorMessage(error));
  return step("create_deal", "success", `Deal created: “${title}”`);
}

async function execUpdateDeal(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (!snapshot || snapshot.entityType !== "deal") {
    return step("update_deal", "skipped", "Only deal triggers can update a deal");
  }

  const update: Record<string, unknown> = {};
  const changes: string[] = [];

  const stageId = configString(config, "stage_id");
  if (stageId) {
    const stage = await lookupName(
      supabase,
      "pipeline_stages",
      ctx.workspaceId,
      stageId,
      "id, pipeline_id, name",
    );
    if (!stage) {
      return step("update_deal", "failed", "The configured stage was not found in this workspace");
    }
    update.stage_id = stageId;
    update.pipeline_id = str(stage, "pipeline_id");
    // Moving into a Won/Lost-named stage applies the same
    // status semantics as the pipeline board.
    update.status = statusForStageName(str(stage, "name") ?? "");
    changes.push(`stage → ${str(stage, "name") ?? stageId}`);
  }

  const priority = configString(config, "priority");
  if (priority) {
    if (!["low", "medium", "high"].includes(priority)) {
      return step("update_deal", "failed", `Unknown deal priority “${priority}”`);
    }
    update.priority = priority;
    changes.push(`priority → ${priority}`);
  }

  if (Object.keys(update).length === 0) {
    return step("update_deal", "failed", "Nothing configured to update on this step");
  }

  const { error } = await supabase
    .from("deals")
    .update(update)
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", snapshot.entityId);

  if (error) return step("update_deal", "failed", errorMessage(error));
  return step("update_deal", "success", `Deal updated (${changes.join(", ")})`);
}

async function execCreateProject(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (
    !snapshot ||
    (snapshot.entityType !== "deal" && snapshot.entityType !== "contact")
  ) {
    return step("create_project", "skipped", "Only deal and contact triggers can create projects");
  }

  const name =
    renderTemplate(configString(config, "name") ?? "", snapshot).trim() ||
    `${snapshot.label} — Project`;

  const { error } = await supabase.from("projects").insert({
    workspace_id: ctx.workspaceId,
    name,
    company_id: snapshot.companyId,
    status: "planning",
    created_by: ctx.userId,
  });

  if (error) return step("create_project", "failed", errorMessage(error));
  return step("create_project", "success", `Project created: “${name}”`);
}

const PROJECT_STATUSES = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];

async function execSetProjectStatus(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (!snapshot || snapshot.entityType !== "project") {
    return step("set_project_status", "skipped", "Only project triggers can set a project status");
  }

  const status = configString(config, "status");
  if (!status || !PROJECT_STATUSES.includes(status)) {
    return step("set_project_status", "failed", `Unknown project status “${status ?? ""}”`);
  }

  const { error } = await supabase
    .from("projects")
    .update({ status })
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", snapshot.entityId);

  if (error) return step("set_project_status", "failed", errorMessage(error));
  return step("set_project_status", "success", `Project status set to ${status}`);
}

async function execCreateNotification(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  const target = configString(config, "target") ?? "entity_owner";

  let recipients: Array<string | null | undefined> = [];

  if (target === "all_admins") {
    const { data } = await supabase
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", ctx.workspaceId)
      .in("role", ["owner", "admin"]);
    recipients = (Array.isArray(data) ? data : []).map((member) =>
      str(asRow(member), "user_id"),
    );
  } else if (target === "entity_owner") {
    if (!snapshot) {
      return step("create_notification", "skipped", "No record, so no record owner to notify");
    }
    recipients = [snapshot.ownerId];
  } else if (target === "specific_member") {
    recipients = [configString(config, "member_id")];
  } else {
    // A raw member id saved directly as the target.
    recipients = [target, configString(config, "member_id")];
  }

  const unique = Array.from(
    new Set(
      recipients.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  );
  if (unique.length === 0) {
    return step("create_notification", "skipped", "No recipients resolved for this notification");
  }

  const title =
    renderTemplate(configString(config, "title") ?? "", snapshot).trim() ||
    `Automation: ${snapshot?.label ?? "scheduled workflow"}`;
  const bodyRaw = configString(config, "body");

  await notify(supabase, {
    workspaceId: ctx.workspaceId,
    userIds: unique,
    type: "automation",
    title,
    body: bodyRaw ? renderTemplate(bodyRaw, snapshot) : null,
    link: snapshot?.link ?? "/control/automation",
  });

  return step(
    "create_notification",
    "success",
    `Notification sent to ${unique.length} member${unique.length === 1 ? "" : "s"}: “${title}”`,
  );
}

async function execAddNote(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (!snapshot) {
    return step("add_note", "skipped", "No record to attach the note to");
  }

  // Activities can hang off contacts, companies and deals only.
  const insert: Record<string, unknown> = {
    workspace_id: ctx.workspaceId,
    activity_type: "note",
    title: "Note from automation",
    created_by: ctx.userId,
  };

  if (snapshot.entityType === "contact") {
    insert.contact_id = snapshot.entityId;
    insert.company_id = snapshot.companyId;
  } else if (snapshot.entityType === "deal") {
    insert.deal_id = snapshot.entityId;
    insert.contact_id = snapshot.contactId;
    insert.company_id = snapshot.companyId;
  } else if (snapshot.entityType === "invoice") {
    if (!snapshot.contactId && !snapshot.companyId) {
      return step("add_note", "skipped", "The invoice has no contact or company to attach the note to");
    }
    insert.contact_id = snapshot.contactId;
    insert.company_id = snapshot.companyId;
  } else {
    return step("add_note", "skipped", "Notes can only be attached to contacts, deals or invoices");
  }

  const text = renderTemplate(configString(config, "text") ?? "", snapshot).trim();
  if (!text) {
    return step("add_note", "failed", "No note text configured on this step");
  }
  insert.description = text;

  const { error } = await supabase.from("activities").insert(insert);
  if (error) return step("add_note", "failed", errorMessage(error));
  return step("add_note", "success", `Note added to ${snapshot.label}`);
}

async function execGenerateInvoiceDraft(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  config: Record<string, unknown>,
): Promise<AutomationStep> {
  const snapshot = ctx.snapshot;
  if (
    !snapshot ||
    (snapshot.entityType !== "deal" && snapshot.entityType !== "contact")
  ) {
    return step("generate_invoice_draft", "skipped", "Only deal and contact triggers can generate invoice drafts");
  }

  const amountCents =
    configNumber(config, "amount_cents") ??
    (snapshot.entityType === "deal" ? snapshot.amountCents : null);
  if (!amountCents || amountCents <= 0) {
    return step(
      "generate_invoice_draft",
      "failed",
      "No amount configured, and the record has no amount to bill",
    );
  }

  // Workspace invoice numbering: INV- + zero-padded count, the
  // same method as the Invoices module.
  const { count } = await supabase
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspaceId);
  const number = `INV-${String((count ?? 0) + 1).padStart(4, "0")}`;

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({
      workspace_id: ctx.workspaceId,
      number,
      status: "draft",
      contact_id: snapshot.contactId,
      company_id: snapshot.companyId,
      currency: configString(config, "currency") ?? snapshot.currency ?? "EUR",
      created_by: ctx.userId,
    })
    .select("id")
    .single();

  const invoiceRow = asRow(invoice);
  const invoiceId = str(invoiceRow, "id");
  if (error || !invoiceId) {
    return step("generate_invoice_draft", "failed", error ? errorMessage(error) : "Invoice could not be created");
  }

  const description =
    renderTemplate(configString(config, "description") ?? "", snapshot).trim() ||
    `Services for ${snapshot.name ?? snapshot.label}`;

  const { error: itemError } = await supabase.from("invoice_items").insert({
    workspace_id: ctx.workspaceId,
    invoice_id: invoiceId,
    description,
    quantity: 1,
    unit_price_cents: Math.round(amountCents),
  });

  if (itemError) {
    // Roll the draft back so a retry starts clean.
    await supabase
      .from("invoices")
      .delete()
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", invoiceId);
    return step("generate_invoice_draft", "failed", errorMessage(itemError));
  }

  return step(
    "generate_invoice_draft",
    "success",
    `Draft invoice ${number} created (${formatMoney(Math.round(amountCents), configString(config, "currency") ?? snapshot.currency ?? "BDT")})`,
  );
}

const DISABLED_REASONS: Record<string, string> = {
  // send_email is fully configurable in the builder, but no
  // email provider is connected — the step is recorded as
  // skipped, never as sent.
  send_email: "Email provider not connected",
  wait: "Needs the background runner (not connected yet)",
};

async function executeAction(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  action: WorkflowAction,
): Promise<AutomationStep> {
  const config = (action.config ?? {}) as Record<string, unknown>;
  try {
    switch (action.type) {
      case "create_task":
        return await execCreateTask(supabase, ctx, config);
      case "add_tag":
        return await execAddTag(supabase, ctx, config);
      case "assign_owner":
        return await execAssignOwner(supabase, ctx, config);
      case "update_contact":
        return await execUpdateContact(supabase, ctx, config);
      case "create_deal":
        return await execCreateDeal(supabase, ctx, config);
      case "update_deal":
        return await execUpdateDeal(supabase, ctx, config);
      case "create_project":
        return await execCreateProject(supabase, ctx, config);
      case "set_project_status":
        return await execSetProjectStatus(supabase, ctx, config);
      case "create_notification":
        return await execCreateNotification(supabase, ctx, config);
      case "add_note":
        return await execAddNote(supabase, ctx, config);
      case "generate_invoice_draft":
        return await execGenerateInvoiceDraft(supabase, ctx, config);
      default:
        return step(
          action.type,
          "skipped",
          DISABLED_REASONS[action.type] ??
            `Unknown action type “${action.type}” — skipped`,
        );
    }
  } catch (error) {
    return step(action.type, "failed", errorMessage(error));
  }
}

function parseCondition(raw: unknown): WorkflowCondition {
  const row = asRow(raw);
  return {
    field: typeof row?.field === "string" ? row.field : "",
    operator: typeof row?.operator === "string" ? row.operator : "eq",
    value:
      typeof row?.value === "string" || typeof row?.value === "number"
        ? row.value
        : null,
  };
}

/** Parses the stored `actions` JSON into a node tree.
 *  Backward compatible by construction: definitions saved
 *  before branching are flat lists of {type, config} rows,
 *  which parse into action nodes unchanged. A row is a
 *  condition node only when it carries type "condition" AND
 *  a condition object; anything else stays an action node,
 *  so a malformed branch can never swallow a real action. */
function parseNodes(raw: unknown): WorkflowNode[] {
  if (!Array.isArray(raw)) return [];
  const nodes: WorkflowNode[] = [];
  for (const item of raw) {
    const row = asRow(item);
    if (!row) continue;
    const type = typeof row.type === "string" ? row.type : "unknown";
    if (type === "condition" && asRow(row.condition)) {
      nodes.push({
        type: "condition",
        condition: parseCondition(row.condition),
        then: parseNodes(row.then),
        else: parseNodes(row.else),
      });
    } else {
      nodes.push({ type, config: asRow(row.config) ?? {} });
    }
  }
  return nodes;
}

function countActionNodes(nodes: WorkflowNode[]): number {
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

function conditionSummary(condition: WorkflowCondition): string {
  return `${condition.field} ${condition.operator} ${JSON.stringify(condition.value)}`;
}

/** Walks a node tree in order, executing action nodes and
 *  recording one step per node (condition nodes record which
 *  branch was taken). When `onlyPaths` is set (retries),
 *  condition nodes are still evaluated so the walk reaches
 *  the right branch, but only the listed action nodes run. */
async function walkNodes(
  supabase: SupabaseServerClient,
  ctx: ActionContext,
  nodes: WorkflowNode[],
  pathPrefix: string,
  steps: AutomationStep[],
  onlyPaths: Set<string> | null,
): Promise<void> {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const path = `${pathPrefix}${index}`;

    if (isConditionNode(node)) {
      const evaluation = evaluateConditions([node.condition], ctx.snapshot);
      const taken = evaluation.passed ? "then" : "else";
      if (!onlyPaths) {
        steps.push({
          type: "condition",
          status: "success",
          path,
          detail: evaluation.passed
            ? `Condition met (${conditionSummary(node.condition)}) — took the Yes branch`
            : `Condition not met (${conditionSummary(node.condition)}) — took the No branch`,
        });
      }
      await walkNodes(
        supabase,
        ctx,
        taken === "then" ? node.then : node.else,
        `${path}.${taken}.`,
        steps,
        onlyPaths,
      );
      continue;
    }

    if (onlyPaths && !onlyPaths.has(path)) continue;
    const result = await executeAction(supabase, ctx, node);
    steps.push({ ...result, path });
  }
}

function parseConditions(raw: unknown): WorkflowCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => asRow(item))
    .filter((item): item is Row => Boolean(item))
    .map((item) => ({
      field: typeof item.field === "string" ? item.field : "",
      operator: typeof item.operator === "string" ? item.operator : "eq",
      value:
        typeof item.value === "string" || typeof item.value === "number"
          ? item.value
          : null,
    }));
}

function statusFromSteps(steps: AutomationStep[]): string {
  const failed = steps.filter((s) => s.status === "failed").length;
  const succeeded = steps.filter((s) => s.status === "success").length;
  if (failed === 0) return "success";
  if (succeeded === 0) return "failed";
  return "partial";
}

// ---------------------------------------------------------
// Execution bookkeeping
// ---------------------------------------------------------

type ExecutionClaim =
  | { kind: "claimed"; id: string }
  | { kind: "duplicate" }
  | { kind: "error" };

async function claimExecution(
  supabase: SupabaseServerClient,
  args: {
    workspaceId: string;
    userId: string;
    workflow: Row;
    trigger: string;
    snapshot: EntitySnapshot | null;
    idempotencyKey: string | null;
  },
): Promise<ExecutionClaim> {
  const { data, error } = await supabase
    .from("automation_executions")
    .insert({
      workspace_id: args.workspaceId,
      workflow_id: str(args.workflow, "id"),
      workflow_name: str(args.workflow, "name") ?? "Workflow",
      workflow_version: Number(args.workflow.version ?? 1) || 1,
      trigger_type: args.trigger,
      entity_type: args.snapshot?.entityType ?? null,
      entity_id: args.snapshot?.entityId ?? null,
      entity_label: args.snapshot?.label ?? null,
      // Placeholder until the run finishes and finalizes the row.
      status: "skipped",
      steps: [],
      idempotency_key: args.idempotencyKey,
      created_by: args.userId,
    })
    .select("id")
    .single();

  if (error) {
    // 23505 = the (workspace_id, idempotency_key) unique index:
    // this business event already ran — skip silently.
    if ((error as { code?: string }).code === "23505") {
      return { kind: "duplicate" };
    }
    return { kind: "error" };
  }

  const id = str(asRow(data), "id");
  return id ? { kind: "claimed", id } : { kind: "error" };
}

async function finalizeExecution(
  supabase: SupabaseServerClient,
  executionId: string,
  status: string,
  steps: AutomationStep[],
  startedAt: number,
  error: string | null,
): Promise<void> {
  await supabase
    .from("automation_executions")
    .update({
      status,
      steps,
      error,
      duration_ms: Math.max(0, Date.now() - startedAt),
    })
    .eq("id", executionId);
}

async function bumpWorkflowCounters(
  supabase: SupabaseServerClient,
  workflow: Row,
  finalStatus: string,
): Promise<void> {
  const workflowId = str(workflow, "id");
  if (!workflowId) return;
  const failed = finalStatus === "failed" || finalStatus === "partial";
  await supabase
    .from("automation_workflows")
    .update({
      run_count: (Number(workflow.run_count ?? 0) || 0) + 1,
      failure_count:
        (Number(workflow.failure_count ?? 0) || 0) + (failed ? 1 : 0),
      last_run_at: new Date().toISOString(),
    })
    .eq("id", workflowId);
}

// Runs one workflow against one snapshot. Shared by the event
// path, the sweep and (with onlyPaths) retries.
async function runWorkflow(
  supabase: SupabaseServerClient,
  args: {
    workspaceId: string;
    userId: string;
    workflow: Row;
    snapshot: EntitySnapshot | null;
    idempotencyKey: string | null;
    onlyPaths?: Set<string> | null;
    preSteps?: AutomationStep[];
    skipConditions?: boolean;
  },
): Promise<{ status: string; steps: AutomationStep[] } | null> {
  const startedAt = Date.now();
  const claim = await claimExecution(supabase, {
    workspaceId: args.workspaceId,
    userId: args.userId,
    workflow: args.workflow,
    trigger: str(args.workflow, "trigger_type") ?? "unknown",
    snapshot: args.snapshot,
    idempotencyKey: args.idempotencyKey,
  });

  if (claim.kind !== "claimed") return null;

  const nodes = parseNodes(args.workflow.actions);
  let steps: AutomationStep[] = [...(args.preSteps ?? [])];

  if (!args.skipConditions) {
    const conditions = parseConditions(args.workflow.conditions);
    const evaluation = evaluateConditions(conditions, args.snapshot);
    if (!evaluation.passed) {
      steps = [
        {
          type: "conditions",
          status: "skipped",
          detail: `Conditions not met: ${evaluation.failures.join("; ")}`,
        },
      ];
      await finalizeExecution(supabase, claim.id, "skipped", steps, startedAt, null);
      await bumpWorkflowCounters(supabase, args.workflow, "skipped");
      return { status: "skipped", steps };
    }
  }

  if (countActionNodes(nodes) === 0) {
    steps.push({
      type: "engine",
      status: "skipped",
      detail: "Workflow has no actions configured",
    });
    await finalizeExecution(supabase, claim.id, "skipped", steps, startedAt, null);
    await bumpWorkflowCounters(supabase, args.workflow, "skipped");
    return { status: "skipped", steps };
  }

  const ctx: ActionContext = {
    workspaceId: args.workspaceId,
    userId: args.userId,
    snapshot: args.snapshot,
  };

  await walkNodes(
    supabase,
    ctx,
    nodes,
    "",
    steps,
    args.onlyPaths ?? null,
  );

  const actionSteps = steps.slice((args.preSteps ?? []).length);
  const finalStatus = statusFromSteps(actionSteps);
  const firstFailure = actionSteps.find((s) => s.status === "failed");

  await finalizeExecution(
    supabase,
    claim.id,
    finalStatus,
    steps,
    startedAt,
    firstFailure ? firstFailure.detail : null,
  );
  await bumpWorkflowCounters(supabase, args.workflow, finalStatus);
  return { status: finalStatus, steps };
}

// ---------------------------------------------------------
// Public API
// ---------------------------------------------------------

export async function emitAutomationEvent(
  supabase: SupabaseServerClient,
  input: {
    workspaceId: string;
    userId: string;
    trigger: TriggerType;
    entityType: AutomationEntity;
    entityId: string;
    source?: "user" | "automation";
    /** Sweep events pass an explicit key; normal events derive
     *  one from the record's timestamps. */
    idempotencyKey?: string;
  },
): Promise<EmitResult> {
  const result: EmitResult = { matched: 0, executed: 0, skipped: 0 };
  try {
    // Loop prevention: automations never trigger automations.
    // Events caused by an automation's own writes stop here,
    // and the action executors above never emit events at all.
    if (input.source === "automation") return result;
    if (!input.workspaceId || !input.entityId) return result;
    if (input.entityType === "none") return result;

    const snapshot = await loadSnapshot(
      supabase,
      input.workspaceId,
      input.entityType,
      input.entityId,
    );
    if (!snapshot) return result;

    const stamp =
      str(snapshot.row, "updated_at") ?? str(snapshot.row, "created_at") ?? "";
    const idempotencyKey =
      input.idempotencyKey ??
      `${input.trigger}:${input.entityId}:${stamp}`;

    const { data: workflows } = await supabase
      .from("automation_workflows")
      .select("*")
      .eq("workspace_id", input.workspaceId)
      .eq("trigger_type", input.trigger)
      .eq("status", "active");

    const active = (Array.isArray(workflows) ? workflows : [])
      .map((workflow) => asRow(workflow))
      .filter((workflow): workflow is Row => Boolean(workflow));
    result.matched = active.length;

    for (const workflow of active) {
      const run = await runWorkflow(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        workflow,
        snapshot,
        idempotencyKey,
      });
      if (!run) continue; // duplicate emit — already ran
      if (run.status === "skipped") result.skipped += 1;
      else result.executed += 1;
    }
  } catch {
    // Automations must never break the action that emitted.
  }
  return result;
}

export async function runAutomationSweep(
  supabase: SupabaseServerClient,
  input: { workspaceId: string; userId: string },
): Promise<SweepResult> {
  const result: SweepResult = {
    overdueChecked: 0,
    deadlinesChecked: 0,
    scheduledRun: 0,
  };

  try {
    if (!input.workspaceId) return result;
    const today = todayDateString();

    // (a) Sent invoices past their due date.
    const { data: overdue } = await supabase
      .from("invoices")
      .select("id, due_date")
      .eq("workspace_id", input.workspaceId)
      .eq("status", "sent")
      .lt("due_date", today);
    const overdueRows = (Array.isArray(overdue) ? overdue : [])
      .map((row) => asRow(row))
      .filter((row): row is Row => Boolean(row));
    result.overdueChecked = overdueRows.length;

    for (const invoice of overdueRows) {
      const invoiceId = str(invoice, "id");
      if (!invoiceId) continue;
      await emitAutomationEvent(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        trigger: "invoice_overdue",
        entityType: "invoice",
        entityId: invoiceId,
        source: "user",
        idempotencyKey: `invoice_overdue:${invoiceId}:${str(invoice, "due_date") ?? ""}`,
      });
    }

    // (b) Open tasks due within the next 24 hours — and not
    // already past due by more than a day.
    const { data: dueTasks } = await supabase
      .from("tasks")
      .select("id, due_date")
      .eq("workspace_id", input.workspaceId)
      .not("status", "in", "(done,cancelled)")
      .gte("due_date", todayDateString(-1))
      .lte("due_date", todayDateString(1));
    const taskRows = (Array.isArray(dueTasks) ? dueTasks : [])
      .map((row) => asRow(row))
      .filter((row): row is Row => Boolean(row));
    result.deadlinesChecked = taskRows.length;

    for (const task of taskRows) {
      const taskId = str(task, "id");
      if (!taskId) continue;
      await emitAutomationEvent(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        trigger: "task_deadline",
        entityType: "task",
        entityId: taskId,
        source: "user",
        idempotencyKey: `task_deadline:${taskId}:${str(task, "due_date") ?? ""}`,
      });
    }

    // (c) Scheduled workflows whose interval has elapsed.
    const { data: scheduled } = await supabase
      .from("automation_workflows")
      .select("*")
      .eq("workspace_id", input.workspaceId)
      .eq("trigger_type", "scheduled")
      .eq("status", "active");
    const scheduledRows = (Array.isArray(scheduled) ? scheduled : [])
      .map((row) => asRow(row))
      .filter((row): row is Row => Boolean(row));

    for (const workflow of scheduledRows) {
      const workflowId = str(workflow, "id");
      if (!workflowId) continue;

      const triggerConfig = asRow(workflow.trigger_config) ?? {};
      const frequency =
        configString(triggerConfig, "frequency") === "weekly"
          ? "weekly"
          : "daily";
      const thresholdMs =
        frequency === "weekly" ? 6.5 * 24 * 60 * 60 * 1000 : 20 * 60 * 60 * 1000;

      const { data: lastRun } = await supabase
        .from("automation_executions")
        .select("created_at")
        .eq("workspace_id", input.workspaceId)
        .eq("workflow_id", workflowId)
        .in("status", ["success", "partial"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const lastRunAt = str(asRow(lastRun), "created_at");
      if (lastRunAt) {
        const elapsed = Date.now() - new Date(lastRunAt).getTime();
        if (Number.isFinite(elapsed) && elapsed < thresholdMs) continue;
      }

      const run = await runWorkflow(supabase, {
        workspaceId: input.workspaceId,
        userId: input.userId,
        workflow,
        snapshot: null,
        idempotencyKey: `scheduled:${workflowId}:${today}`,
      });
      if (run) result.scheduledRun += 1;
    }
  } catch {
    // The sweep is best-effort, like every engine entry point.
  }

  return result;
}

export async function retryExecution(
  supabase: SupabaseServerClient,
  input: { workspaceId: string; userId: string; executionId: string },
): Promise<RetryResult> {
  const result: RetryResult = { retried: 0, succeeded: 0 };
  try {
    if (!input.workspaceId || !input.executionId) return result;

    const { data: executionData } = await supabase
      .from("automation_executions")
      .select("*")
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.executionId)
      .maybeSingle();
    const execution = asRow(executionData);
    if (!execution) return result;
    // Test runs describe hypothetical steps — nothing to retry.
    if (str(execution, "status") === "test") return result;

    const previousSteps = (
      Array.isArray(execution.steps) ? execution.steps : []
    )
      .map((item) => asRow(item))
      .filter((item): item is Row => Boolean(item));
    // Steps written since branching carry their node path.
    // Older flat runs have no path — there the step's index
    // in the array IS the top-level node index, so it serves
    // as the path unchanged.
    const failedPaths = new Set<string>();
    previousSteps.forEach((previous, index) => {
      if (previous.status === "failed") {
        failedPaths.add(
          typeof previous.path === "string" ? previous.path : String(index),
        );
      }
    });
    if (failedPaths.size === 0) return result;

    const workflowId = str(execution, "workflow_id");
    if (!workflowId) return result;

    const { data: workflowData } = await supabase
      .from("automation_workflows")
      .select("*")
      .eq("workspace_id", input.workspaceId)
      .eq("id", workflowId)
      .maybeSingle();
    const workflow = asRow(workflowData);
    if (!workflow) return result;

    // Re-fetch the record so the retry acts on current data,
    // and run the workflow's CURRENT action configs.
    let snapshot: EntitySnapshot | null = null;
    const entityType = str(execution, "entity_type");
    const entityId = str(execution, "entity_id");
    if (entityType && entityId && entityType !== "none") {
      snapshot = await loadSnapshot(
        supabase,
        input.workspaceId,
        entityType as EntityType,
        entityId,
      );
    }

    const run = await runWorkflow(supabase, {
      workspaceId: input.workspaceId,
      userId: input.userId,
      workflow,
      snapshot,
      // Retries are explicit user actions — never deduped.
      idempotencyKey: null,
      onlyPaths: failedPaths,
      skipConditions: true,
      preSteps: [
        {
          type: "retry",
          status: "success",
          detail: `Retry of execution ${input.executionId}`,
        },
      ],
    });
    if (!run) return result;

    const retriedSteps = run.steps.slice(1);
    result.retried = retriedSteps.length;
    result.succeeded = retriedSteps.filter(
      (s) => s.status === "success",
    ).length;
  } catch {
    // Never throw into the logs page.
  }
  return result;
}

function describeWouldRun(
  action: WorkflowAction,
  snapshot: EntitySnapshot | null,
): string {
  const config = (action.config ?? {}) as Record<string, unknown>;
  const render = (value: string | null) =>
    value ? renderTemplate(value, snapshot) : "";
  switch (action.type) {
    case "create_task":
      return `Would create task “${render(configString(config, "title")) || `Follow up: ${snapshot?.label ?? "record"}`}”`;
    case "add_tag":
      return `Would add tag “${configString(config, "tag_name") ?? ""}” to the contact`;
    case "assign_owner":
      return "Would assign the configured member as owner";
    case "update_contact":
      return "Would update the contact's lead status / lifecycle stage";
    case "create_deal":
      return `Would create deal “${render(configString(config, "title")) || `${snapshot?.label ?? "Lead"} — Deal`}”`;
    case "update_deal":
      return "Would update the deal (stage and/or priority)";
    case "create_project":
      return `Would create project “${render(configString(config, "name")) || `${snapshot?.label ?? "Record"} — Project`}”`;
    case "set_project_status":
      return `Would set the project status to ${configString(config, "status") ?? "?"}`;
    case "create_notification":
      return `Would notify ${configString(config, "target") ?? "entity_owner"}: “${render(configString(config, "title"))}”`;
    case "add_note":
      return `Would add the note “${render(configString(config, "text"))}”`;
    case "generate_invoice_draft":
      return "Would generate a draft invoice for the configured/record amount";
    case "send_email":
      return `Would send the email “${configString(config, "subject") ?? ""}” — but no email provider is connected, so a real run records this step as skipped`;
    case "wait": {
      const amount = configNumber(config, "amount");
      const unit = configString(config, "unit") ?? "days";
      return `Would wait ${amount ?? "?"} ${unit} — but the background runner is not connected, so a real run records this step as skipped`;
    }
    default:
      return `Would run “${action.type}”`;
  }
}

/** Dry-run walk of the node tree for test runs: reports the
 *  path the run WOULD take — every node visited, each
 *  condition's branch decision for this record, and the
 *  actions on the branch not taken (marked as such). */
function describeNodeWalk(
  nodes: WorkflowNode[],
  snapshot: EntitySnapshot | null,
  pathPrefix: string,
  steps: AutomationStep[],
): void {
  nodes.forEach((node, index) => {
    const path = `${pathPrefix}${index}`;
    if (isConditionNode(node)) {
      const evaluation = evaluateConditions([node.condition], snapshot);
      const taken = evaluation.passed ? "then" : "else";
      steps.push({
        type: "condition",
        status: evaluation.passed ? "success" : "skipped",
        path,
        detail: evaluation.passed
          ? `Condition met (${conditionSummary(node.condition)}) — the Yes branch would run`
          : `Condition not met (${conditionSummary(node.condition)}) — the No branch would run`,
      });
      describeNodeWalk(
        taken === "then" ? node.then : node.else,
        snapshot,
        `${path}.${taken}.`,
        steps,
      );
      const other = taken === "then" ? node.else : node.then;
      const otherName = taken === "then" ? "No" : "Yes";
      other.forEach((skippedNode, skippedIndex) => {
        if (isConditionNode(skippedNode)) {
          steps.push({
            type: "condition",
            status: "skipped",
            path: `${path}.${taken === "then" ? "else" : "then"}.${skippedIndex}`,
            detail: `Not evaluated — the ${otherName} branch was not taken`,
          });
        } else {
          steps.push({
            type: skippedNode.type,
            status: "skipped",
            path: `${path}.${taken === "then" ? "else" : "then"}.${skippedIndex}`,
            detail: `Not taken (the ${otherName} branch did not run): ${describeWouldRun(skippedNode, snapshot)}`,
          });
        }
      });
      return;
    }
    steps.push({
      type: node.type,
      status: "skipped",
      path,
      detail: describeWouldRun(node, snapshot),
    });
  });
}

export async function testWorkflow(
  supabase: SupabaseServerClient,
  input: {
    workspaceId: string;
    userId: string;
    workflowId: string;
    entityId: string;
  },
): Promise<TestResult | null> {
  try {
    if (!input.workspaceId || !input.workflowId || !input.entityId) {
      return null;
    }

    const { data: workflowData } = await supabase
      .from("automation_workflows")
      .select("*")
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.workflowId)
      .maybeSingle();
    const workflow = asRow(workflowData);
    if (!workflow) return null;

    const triggerType = str(workflow, "trigger_type") ?? "";
    const entityType = TRIGGER_MAP[triggerType]?.entity ?? "none";

    let snapshot: EntitySnapshot | null = null;
    if (entityType !== "none") {
      snapshot = await loadSnapshot(
        supabase,
        input.workspaceId,
        entityType,
        input.entityId,
      );
      if (!snapshot) return null;
    }

    const steps: AutomationStep[] = [];
    const conditions = parseConditions(workflow.conditions);
    const evaluation = evaluateConditions(conditions, snapshot);
    steps.push({
      type: "conditions",
      status: evaluation.passed ? "success" : "skipped",
      detail: evaluation.passed
        ? conditions.length === 0
          ? "No conditions — the workflow would run for every matching event"
          : "All conditions pass for this record"
        : `Conditions would block this run: ${evaluation.failures.join("; ")}`,
    });

    if (evaluation.passed) {
      describeNodeWalk(parseNodes(workflow.actions), snapshot, "", steps);
    }

    // The only write in a test run: the execution log row,
    // marked status "test". Nothing else is touched.
    await supabase.from("automation_executions").insert({
      workspace_id: input.workspaceId,
      workflow_id: input.workflowId,
      workflow_name: str(workflow, "name") ?? "Workflow",
      workflow_version: Number(workflow.version ?? 1) || 1,
      trigger_type: triggerType,
      entity_type: snapshot?.entityType ?? null,
      entity_id: snapshot?.entityId ?? null,
      entity_label: snapshot?.label ?? null,
      status: "test",
      steps,
      idempotency_key: null,
      created_by: input.userId,
    });

    return { status: "test", steps };
  } catch {
    return null;
  }
}
