import { describe, expect, it } from "vitest";
import {
  ACTION_MAP,
  ACTIONS,
  CONDITION_FIELDS,
  TRIGGER_MAP,
  TRIGGERS,
  isConditionNode,
  type WorkflowAction,
  type WorkflowConditionNode,
} from "@/lib/control/automation-catalog";

// NOTE: the condition EVALUATOR (evaluateConditions — eq/neq/gte/lte/
// has_tag over a record snapshot) lives in src/lib/control/automation.ts,
// which is NOT covered here: the function is not exported, and the
// module imports the server-only Supabase client chain
// (@/lib/control/notify -> @/lib/supabase/server), which cannot load
// under Vitest's node environment. What CAN be tested cleanly is the
// pure catalog the evaluator is driven by: node shapes and the
// trigger/action/condition-field registries.

describe("isConditionNode", () => {
  it("recognises a condition node", () => {
    const node: WorkflowConditionNode = {
      type: "condition",
      condition: { field: "status", operator: "eq", value: "won" },
      then: [],
      else: [],
    };
    expect(isConditionNode(node)).toBe(true);
  });

  it("rejects a plain action node", () => {
    const node: WorkflowAction = { type: "create_task", config: {} };
    expect(isConditionNode(node)).toBe(false);
  });
});

describe("automation catalog registries", () => {
  it("indexes every trigger in TRIGGER_MAP under its own type", () => {
    for (const trigger of TRIGGERS) {
      expect(TRIGGER_MAP[trigger.type]).toBe(trigger);
    }
  });

  it("has no duplicate trigger types", () => {
    const types = TRIGGERS.map((t) => t.type);
    expect(new Set(types).size).toBe(types.length);
  });

  it("indexes every action in ACTION_MAP under its own type", () => {
    for (const action of ACTIONS) {
      expect(ACTION_MAP[action.type]).toBe(action);
    }
  });

  it("has no duplicate action types", () => {
    const types = ACTIONS.map((a) => a.type);
    expect(new Set(types).size).toBe(types.length);
  });

  it("defines condition fields only for known entities, each with fields", () => {
    const entities = Object.keys(CONDITION_FIELDS);
    expect(entities.length).toBeGreaterThan(0);
    for (const entity of entities) {
      const fields = CONDITION_FIELDS[entity as keyof typeof CONDITION_FIELDS];
      expect(Array.isArray(fields)).toBe(true);
      expect(fields!.length).toBeGreaterThan(0);
    }
  });

  it("gives every condition field a non-empty operator list", () => {
    for (const fields of Object.values(CONDITION_FIELDS)) {
      for (const field of fields ?? []) {
        expect(field.operators.length).toBeGreaterThan(0);
      }
    }
  });
});
