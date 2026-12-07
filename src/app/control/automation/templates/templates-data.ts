// The five workflow templates from the spec (Page 8.3).
// Each definition is exactly what Install writes into
// automation_workflows — no hidden steps. Where a template
// needs something only the user can choose (like which
// project a follow-up task belongs to), the card copy says
// so, and the builder's validation will flag it on save.

import type {
  TriggerType,
  WorkflowAction,
  WorkflowCondition,
} from "@/lib/control/automation-catalog";

export type WorkflowTemplate = {
  slug: string;
  name: string;
  description: string;
  /** Extra honest note shown on the card ("" when none). */
  note: string;
  triggerType: TriggerType;
  triggerConfig: Record<string, unknown>;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
};

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    slug: "new-lead-follow-up",
    name: "New lead follow-up",
    description:
      "When a new lead is captured, create a follow-up task due in one day and notify the lead's owner, so no lead sits untouched.",
    note: "Tasks live inside projects in Brand You Brain — after installing, open the builder and choose which project the follow-up task belongs to (the builder flags this until you do).",
    triggerType: "lead_created",
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        type: "create_task",
        config: { title: "Follow up with {name}", due_days: 1 },
      },
      {
        type: "create_notification",
        config: {
          target: "entity_owner",
          title: "New lead: {name}",
          body: "A new lead was captured. The follow-up task is due tomorrow.",
        },
      },
    ],
  },
  {
    slug: "deal-won-project-creation",
    name: "Deal won → project creation",
    description:
      "When a deal is won, spin up its delivery project automatically and tag the client contact, so delivery starts the moment the deal closes.",
    note: "",
    triggerType: "deal_won",
    triggerConfig: {},
    conditions: [],
    actions: [
      { type: "create_project", config: { name: "{name} — delivery" } },
      { type: "add_tag", config: { tag_name: "client" } },
    ],
  },
  {
    slug: "invoice-overdue-notification",
    name: "Invoice overdue notification",
    description:
      "When an invoice passes its due date still unpaid, notify every owner and admin so someone chases it the same day.",
    note: "Overdue invoices are found by the scheduled checks — a team member runs them from the automation overview, since there is no background worker yet.",
    triggerType: "invoice_overdue",
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        type: "create_notification",
        config: {
          target: "all_admins",
          title: "Invoice overdue: {name}",
          body: "{amount} was due on {due_date} and is still unpaid.",
        },
      },
    ],
  },
  {
    slug: "task-deadline-reminder",
    name: "Task deadline reminder",
    description:
      "When a task's deadline is within 24 hours, notify the person it is assigned to before it slips.",
    note: "Deadlines are found by the scheduled checks — a team member runs them from the automation overview, since there is no background worker yet.",
    triggerType: "task_deadline",
    triggerConfig: {},
    conditions: [],
    actions: [
      {
        type: "create_notification",
        config: {
          target: "entity_owner",
          title: "Task due soon: {name}",
          body: "This task is due on {due_date}.",
        },
      },
    ],
  },
  {
    slug: "new-client-onboarding",
    name: "New client onboarding",
    description:
      "When a deal is won, create the onboarding project, tag the contact as a client and notify the deal's owner — the full new-client starting pack in one rule.",
    note: "",
    triggerType: "deal_won",
    triggerConfig: {},
    conditions: [],
    actions: [
      { type: "create_project", config: { name: "{name} — onboarding" } },
      { type: "add_tag", config: { tag_name: "client" } },
      {
        type: "create_notification",
        config: {
          target: "entity_owner",
          title: "New client: {name}",
          body: "The onboarding project was created and the contact was tagged as a client.",
        },
      },
    ],
  },
];
