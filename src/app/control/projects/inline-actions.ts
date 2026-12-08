"use server";

import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES } from "@/types/control/projects";

export type InlineResult = { ok: true } | { ok: false; error: string };

const SAVE_ERROR = "Could not save. Your change was undone.";

// Widened status set from the projects-depth migration (the shared
// PROJECT_STATUSES list predates it — same local list as [id]/actions).
const PROJECT_STATUS_VALUES = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
] as const;

const PROJECT_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

function isDateOrNull(value: string | null | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    /^\d{4}-\d{2}-\d{2}$/.test(value)
  );
}

export type ProjectPatch = {
  name?: string;
  icon?: string | null;
  status?: string;
  priority?: string;
  manager_id?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  company_id?: string | null;
};

/**
 * Inline project update used by the project header, the projects index
 * board and card quick actions. Workspace-guarded, returns {ok} so the
 * client can stay optimistic and revert on failure. Emits the same
 * project_status_changed automation event as the form action when the
 * status actually changes.
 */
export async function updateProjectInline(
  projectId: string,
  patch: ProjectPatch
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: existing } = await supabase
    .from("projects")
    .select("id, status, manager_id")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Project not found in this workspace." };
  }

  const payload: Record<string, unknown> = {};

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) return { ok: false, error: "Name cannot be empty." };
    payload.name = name;
  }
  if (patch.icon !== undefined) {
    const icon = patch.icon?.trim() ?? null;
    if (icon !== null && (icon.length === 0 || icon.length > 16)) {
      return { ok: false, error: "That icon looks invalid." };
    }
    payload.icon = icon;
  }
  if (patch.status !== undefined) {
    if (!(PROJECT_STATUS_VALUES as readonly string[]).includes(patch.status)) {
      return { ok: false, error: "Unknown project status." };
    }
    payload.status = patch.status;
  }
  if (patch.priority !== undefined) {
    if (!(PROJECT_PRIORITIES as readonly string[]).includes(patch.priority)) {
      return { ok: false, error: "Unknown priority." };
    }
    payload.priority = patch.priority;
  }
  if (patch.manager_id !== undefined) {
    if (patch.manager_id !== null) {
      const { data: member } = await supabase
        .from("workspace_members")
        .select("user_id")
        .eq("workspace_id", workspaceId)
        .eq("user_id", patch.manager_id)
        .maybeSingle();
      if (!member) {
        return { ok: false, error: "Manager is not a workspace member." };
      }
    }
    payload.manager_id = patch.manager_id;
  }
  if (patch.start_date !== undefined) {
    if (!isDateOrNull(patch.start_date)) {
      return { ok: false, error: "Invalid start date." };
    }
    payload.start_date = patch.start_date;
  }
  if (patch.due_date !== undefined) {
    if (!isDateOrNull(patch.due_date)) {
      return { ok: false, error: "Invalid due date." };
    }
    payload.due_date = patch.due_date;
  }
  if (patch.company_id !== undefined) {
    if (patch.company_id !== null) {
      const { data: company } = await supabase
        .from("companies")
        .select("id")
        .eq("id", patch.company_id)
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      if (!company) {
        return { ok: false, error: "Company not found in this workspace." };
      }
    }
    payload.company_id = patch.company_id;
  }

  if (Object.keys(payload).length === 0) {
    return { ok: false, error: "Nothing to update." };
  }

  const previousStatus = (existing.status as string | null) ?? null;

  let { error } = await supabase
    .from("projects")
    .update(payload)
    .eq("id", projectId)
    .eq("workspace_id", workspaceId);

  if (error) {
    // Pre-depth-migration fallback (mirrors the form action): retry
    // with core fields only; a widened status falls back to the
    // project's current status.
    const core: Record<string, unknown> = {};
    for (const key of ["name", "start_date", "due_date", "company_id"]) {
      if (key in payload) core[key] = payload[key];
    }
    if ("status" in payload) {
      core.status = (PROJECT_STATUSES as readonly string[]).includes(
        payload.status as string
      )
        ? payload.status
        : (previousStatus ?? "planning");
    }
    if (Object.keys(core).length === 0) {
      return { ok: false, error: SAVE_ERROR };
    }
    ({ error } = await supabase
      .from("projects")
      .update(core)
      .eq("id", projectId)
      .eq("workspace_id", workspaceId));
  }

  if (error) {
    return { ok: false, error: SAVE_ERROR };
  }

  if (
    patch.status !== undefined &&
    previousStatus !== null &&
    previousStatus !== patch.status
  ) {
    await emitAutomationEvent(supabase, {
      workspaceId,
      userId: context.userId,
      trigger: "project_status_changed",
      entityType: "project",
      entityId: projectId,
    });
  }

  return { ok: true };
}

export type MilestonePatch = {
  name?: string;
  due_date?: string | null;
};

/** Inline milestone rename / due-date edit (project panel + cross-project page). */
export async function updateMilestoneInline(
  milestoneId: string,
  patch: MilestonePatch
): Promise<InlineResult> {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const { data: existing } = await supabase
    .from("project_milestones")
    .select("id")
    .eq("id", milestoneId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Milestone not found in this workspace." };
  }

  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) return { ok: false, error: "Name cannot be empty." };
    payload.name = name;
  }
  if (patch.due_date !== undefined) {
    if (!isDateOrNull(patch.due_date)) {
      return { ok: false, error: "Invalid due date." };
    }
    payload.due_date = patch.due_date;
  }
  if (Object.keys(payload).length === 0) {
    return { ok: false, error: "Nothing to update." };
  }

  const { error } = await supabase
    .from("project_milestones")
    .update(payload)
    .eq("id", milestoneId)
    .eq("workspace_id", workspaceId);

  if (error) {
    return { ok: false, error: SAVE_ERROR };
  }
  return { ok: true };
}
