// =========================================================
// BRAND YOU BRAIN — AUTOMATION CATALOG (spec Module 08)
// Pure data + types describing every trigger, condition field
// and action the automation engine (lib/control/automation.ts)
// understands. This module has NO server imports on purpose:
// the workflow builder UI (client components) renders its
// forms from these definitions, and the engine validates and
// executes against the same source of truth.
//
// Money convention: the whole automation layer speaks integer
// cents (config key `amount_cents`, valueKind "money"). The
// deals table stores `value` in major currency units, so the
// engine converts at its boundary (value × 100).
// =========================================================

export type TriggerType =
  | "contact_created"
  | "lead_created"
  | "deal_created"
  | "deal_stage_changed"
  | "deal_won"
  | "deal_lost"
  | "task_created"
  | "task_completed"
  | "project_created"
  | "project_status_changed"
  | "invoice_created"
  | "payment_received"
  | "invoice_overdue"
  | "task_deadline"
  | "scheduled";

export type AutomationEntity =
  | "contact"
  | "deal"
  | "task"
  | "project"
  | "invoice"
  | "none";

export type TriggerDef = {
  type: TriggerType;
  label: string;
  entity: AutomationEntity;
  /** Sweep triggers are not emitted by user actions; the
   *  on-demand sweep (runAutomationSweep) fires them. */
  sweep?: boolean;
  description: string;
};

export const TRIGGERS: TriggerDef[] = [
  {
    type: "contact_created",
    label: "Contact created",
    entity: "contact",
    description: "Runs when a new contact is added to the workspace.",
  },
  {
    type: "lead_created",
    label: "Lead created",
    entity: "contact",
    description:
      "Runs when a new lead is captured (leads are contacts with lifecycle stage “lead”).",
  },
  {
    type: "deal_created",
    label: "Deal created",
    entity: "deal",
    description: "Runs when a new deal is created in any pipeline.",
  },
  {
    type: "deal_stage_changed",
    label: "Deal stage changed",
    entity: "deal",
    description: "Runs whenever a deal moves to a different pipeline stage.",
  },
  {
    type: "deal_won",
    label: "Deal won",
    entity: "deal",
    description: "Runs when a deal moves into the Won stage.",
  },
  {
    type: "deal_lost",
    label: "Deal lost",
    entity: "deal",
    description: "Runs when a deal moves into the Lost stage.",
  },
  {
    type: "task_created",
    label: "Task created",
    entity: "task",
    description: "Runs when a new task is created in any project.",
  },
  {
    type: "task_completed",
    label: "Task completed",
    entity: "task",
    description: "Runs when a task is marked done.",
  },
  {
    type: "project_created",
    label: "Project created",
    entity: "project",
    description: "Runs when a new project is created.",
  },
  {
    type: "project_status_changed",
    label: "Project status changed",
    entity: "project",
    description: "Runs whenever a project's status changes.",
  },
  {
    type: "invoice_created",
    label: "Invoice created",
    entity: "invoice",
    description: "Runs when a new invoice is created.",
  },
  {
    type: "payment_received",
    label: "Payment received",
    entity: "invoice",
    description: "Runs when a payment is recorded against an invoice.",
  },
  {
    type: "invoice_overdue",
    label: "Invoice overdue",
    entity: "invoice",
    sweep: true,
    description:
      "Runs for each sent invoice past its due date. Checked when a team member runs the automation sweep — there is no background worker yet.",
  },
  {
    type: "task_deadline",
    label: "Task deadline approaching",
    entity: "task",
    sweep: true,
    description:
      "Runs for open tasks due within the next 24 hours. Checked when a team member runs the automation sweep — there is no background worker yet.",
  },
  {
    type: "scheduled",
    label: "On a schedule",
    entity: "none",
    sweep: true,
    description:
      "Runs on a daily or weekly rhythm (set in the trigger settings). Fires from the automation sweep when the interval has elapsed — there is no background worker yet.",
  },
];

export const TRIGGER_MAP: Record<string, TriggerDef> = Object.fromEntries(
  TRIGGERS.map((trigger) => [trigger.type, trigger]),
);

// ---------------------------------------------------------
// Conditions
// ---------------------------------------------------------

export type WorkflowCondition = {
  field: string;
  operator: string;
  value: string | number | null;
};

export type ConditionValueKind =
  | "text"
  | "money"
  | "member"
  | "stage"
  | "project"
  | "status"
  | "tag";

export type ConditionFieldDef = {
  field: string;
  label: string;
  operators: string[];
  valueKind: ConditionValueKind;
};

export const CONDITION_FIELDS: Partial<
  Record<AutomationEntity, ConditionFieldDef[]>
> = {
  contact: [
    { field: "tag", label: "Has tag", operators: ["has_tag"], valueKind: "tag" },
    {
      field: "lead_status",
      label: "Lead status",
      operators: ["eq", "neq"],
      valueKind: "status",
    },
    {
      field: "lifecycle_stage",
      label: "Lifecycle stage",
      operators: ["eq"],
      valueKind: "status",
    },
    { field: "source", label: "Source", operators: ["eq"], valueKind: "text" },
    { field: "owner", label: "Assigned to", operators: ["eq"], valueKind: "member" },
  ],
  deal: [
    {
      field: "value",
      label: "Deal value",
      operators: ["gte", "lte"],
      valueKind: "money",
    },
    { field: "stage", label: "Stage", operators: ["eq"], valueKind: "stage" },
    { field: "owner", label: "Assigned to", operators: ["eq"], valueKind: "member" },
  ],
  task: [
    {
      field: "priority",
      label: "Priority",
      operators: ["eq"],
      valueKind: "text",
    },
    { field: "project", label: "Project", operators: ["eq"], valueKind: "project" },
    {
      field: "assignee",
      label: "Assignee",
      operators: ["eq"],
      valueKind: "member",
    },
  ],
  project: [
    { field: "status", label: "Status", operators: ["eq"], valueKind: "status" },
  ],
  invoice: [
    {
      field: "amount",
      label: "Invoice total",
      operators: ["gte", "lte"],
      valueKind: "money",
    },
    { field: "status", label: "Status", operators: ["eq"], valueKind: "status" },
  ],
};

// ---------------------------------------------------------
// Actions
// ---------------------------------------------------------

export type WorkflowAction = {
  type: string;
  config: Record<string, unknown>;
};

// ---------------------------------------------------------
// Workflow definition nodes. A workflow's `actions` JSON is
// an ordered list of nodes: plain actions (the shape above,
// unchanged since the first automation sprint — every
// existing saved workflow is a flat list of these) and
// condition nodes, which own two child node lists. Old
// definitions load unchanged: a flat action list is simply
// a node list with no condition nodes in it.
// ---------------------------------------------------------

export type WorkflowConditionNode = {
  type: "condition";
  condition: WorkflowCondition;
  then: WorkflowNode[];
  else: WorkflowNode[];
};

export type WorkflowNode = WorkflowAction | WorkflowConditionNode;

export function isConditionNode(
  node: WorkflowNode,
): node is WorkflowConditionNode {
  return node.type === "condition";
}

export type ActionConfigFieldKind =
  | "text"
  | "textarea"
  | "member"
  | "project"
  | "stage"
  | "status"
  | "number"
  | "money"
  | "select";

export type ActionConfigField = {
  key: string;
  label: string;
  kind: ActionConfigFieldKind;
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
};

export type ActionDef = {
  type: string;
  label: string;
  appliesTo: AutomationEntity[];
  configFields: ActionConfigField[];
};

const LEAD_STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "qualified", label: "Qualified" },
  { value: "unqualified", label: "Unqualified" },
  { value: "nurturing", label: "Nurturing" },
  { value: "converted", label: "Converted" },
  { value: "lost", label: "Lost" },
];

const LIFECYCLE_STAGE_OPTIONS = [
  { value: "lead", label: "Lead" },
  { value: "prospect", label: "Prospect" },
  { value: "customer", label: "Customer" },
  { value: "partner", label: "Partner" },
  { value: "inactive", label: "Inactive" },
];

const PROJECT_STATUS_OPTIONS = [
  { value: "planning", label: "Planning" },
  { value: "not_started", label: "Not started" },
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On hold" },
  { value: "at_risk", label: "At risk" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "archived", label: "Archived" },
];

const TASK_PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const DEAL_PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const ACTIONS: ActionDef[] = [
  {
    type: "create_task",
    label: "Create task",
    appliesTo: ["contact", "deal", "task", "project", "invoice", "none"],
    configFields: [
      { key: "title", label: "Task title", kind: "text" },
      {
        key: "project_id",
        label: "Project (defaults to the record's project)",
        kind: "project",
      },
      { key: "assignee_id", label: "Assignee", kind: "member" },
      { key: "due_days", label: "Due in (days)", kind: "number" },
      {
        key: "priority",
        label: "Priority",
        kind: "select",
        options: TASK_PRIORITY_OPTIONS,
      },
    ],
  },
  {
    type: "add_tag",
    label: "Add tag to contact",
    appliesTo: ["contact", "deal", "invoice"],
    configFields: [
      { key: "tag_name", label: "Tag name", kind: "text", required: true },
    ],
  },
  {
    type: "assign_owner",
    label: "Assign owner",
    appliesTo: ["contact", "deal", "task", "project"],
    configFields: [
      { key: "member_id", label: "Team member", kind: "member", required: true },
    ],
  },
  {
    type: "update_contact",
    label: "Update contact",
    appliesTo: ["contact", "deal", "invoice"],
    configFields: [
      {
        key: "lead_status",
        label: "Lead status",
        kind: "select",
        options: LEAD_STATUS_OPTIONS,
      },
      {
        key: "lifecycle_stage",
        label: "Lifecycle stage",
        kind: "select",
        options: LIFECYCLE_STAGE_OPTIONS,
      },
    ],
  },
  {
    type: "create_deal",
    label: "Create deal",
    appliesTo: ["contact"],
    configFields: [
      { key: "title", label: "Deal title", kind: "text" },
      { key: "amount_cents", label: "Deal value", kind: "money" },
    ],
  },
  {
    type: "update_deal",
    label: "Update deal",
    appliesTo: ["deal"],
    configFields: [
      { key: "stage_id", label: "Move to stage", kind: "stage" },
      {
        key: "priority",
        label: "Priority",
        kind: "select",
        options: DEAL_PRIORITY_OPTIONS,
      },
    ],
  },
  {
    type: "create_project",
    label: "Create project",
    appliesTo: ["contact", "deal"],
    configFields: [
      { key: "name", label: "Project name", kind: "text", required: true },
    ],
  },
  {
    type: "set_project_status",
    label: "Set project status",
    appliesTo: ["project"],
    configFields: [
      {
        key: "status",
        label: "Status",
        kind: "status",
        options: PROJECT_STATUS_OPTIONS,
        required: true,
      },
    ],
  },
  {
    type: "create_notification",
    label: "Create notification",
    appliesTo: ["contact", "deal", "task", "project", "invoice", "none"],
    configFields: [
      {
        key: "target",
        label: "Notify",
        kind: "select",
        options: [
          { value: "entity_owner", label: "The record's owner" },
          { value: "all_admins", label: "All owners & admins" },
          { value: "specific_member", label: "A specific member" },
        ],
        required: true,
      },
      { key: "member_id", label: "Member (for “specific member”)", kind: "member" },
      { key: "title", label: "Title", kind: "text", required: true },
      { key: "body", label: "Message", kind: "textarea" },
    ],
  },
  {
    type: "add_note",
    label: "Add internal note",
    appliesTo: ["contact", "deal", "invoice"],
    configFields: [
      { key: "text", label: "Note", kind: "textarea", required: true },
    ],
  },
  {
    type: "generate_invoice_draft",
    label: "Generate invoice draft",
    appliesTo: ["contact", "deal"],
    configFields: [
      { key: "description", label: "Line item description", kind: "text" },
      {
        key: "amount_cents",
        label: "Amount (defaults to the deal value)",
        kind: "money",
      },
      {
        key: "currency",
        label: "Currency",
        kind: "select",
        options: [
          { value: "EUR", label: "EUR" },
          { value: "USD", label: "USD" },
          { value: "BDT", label: "BDT" },
        ],
      },
    ],
  },
  {
    // Configurable in the builder, but execution is gated:
    // there is no email provider connected yet, so the engine
    // records this step as skipped ("Email provider not
    // connected") and never pretends to send. See ACTION_GATES.
    type: "send_email",
    label: "Send email",
    appliesTo: ["contact", "deal", "invoice"],
    configFields: [
      {
        key: "to",
        label: "To (blank = the record's email)",
        kind: "text",
      },
      { key: "subject", label: "Subject", kind: "text", required: true },
      { key: "body", label: "Body", kind: "textarea" },
    ],
  },
  {
    // Configurable in the builder, but execution is gated:
    // there is no background runner yet, so the engine records
    // this step as skipped instead of actually delaying.
    type: "wait",
    label: "Wait / delay",
    appliesTo: ["contact", "deal", "task", "project", "invoice", "none"],
    configFields: [
      { key: "amount", label: "Wait for", kind: "number", required: true },
      {
        key: "unit",
        label: "Unit",
        kind: "select",
        options: [
          { value: "minutes", label: "Minutes" },
          { value: "hours", label: "Hours" },
          { value: "days", label: "Days" },
        ],
        required: true,
      },
    ],
  },
];

export const ACTION_MAP: Record<string, ActionDef> = Object.fromEntries(
  ACTIONS.map((action) => [action.type, action]),
);

/** Actions that are fully configurable in the builder but
 *  whose execution is gated on infrastructure Brand You Brain
 *  does not have yet. The builder shows the badge next to
 *  them; the engine has no executor for them and records the
 *  step as skipped with the honest reason. Nothing is faked. */
export const ACTION_GATES: Record<string, string> = {
  send_email: "Needs email provider",
  wait: "Needs background runner",
};
