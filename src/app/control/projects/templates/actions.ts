"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { emitAutomationEvent } from "@/lib/control/automation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToDate,
  offsetDaysBetween,
  parseBlueprint,
  TEMPLATE_TASK_PRIORITIES,
  type Blueprint,
} from "./types";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function intOr(value: string | null, fallback: number, min = 0): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

function intOrNull(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function taskPriority(value: string | null): string {
  return value &&
    (TEMPLATE_TASK_PRIORITIES as readonly string[]).includes(value)
    ? value
    : "medium";
}

function templatesPath(): string {
  return "/control/projects/templates";
}

function templatePath(id: string): string {
  return `/control/projects/templates/${id}`;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Load one template of the active workspace (null when missing / not live).
async function loadTemplate(
  supabase: SupabaseServerClient,
  workspaceId: string,
  templateId: string
): Promise<{ id: string; blueprint: Blueprint } | null> {
  const { data, error } = await supabase
    .from("project_templates")
    .select("id, blueprint")
    .eq("id", templateId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error || !data) return null;
  return { id: data.id as string, blueprint: parseBlueprint(data.blueprint) };
}

// Blueprint edits are read-modify-write on the jsonb column, always
// scoped to the active workspace.
async function saveBlueprint(
  supabase: SupabaseServerClient,
  workspaceId: string,
  templateId: string,
  blueprint: Blueprint
): Promise<boolean> {
  const { error } = await supabase
    .from("project_templates")
    .update({ blueprint })
    .eq("id", templateId)
    .eq("workspace_id", workspaceId);
  return !error;
}

export async function createTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect(`${templatesPath()}?error=missing-name`);
  }

  const { data, error } = await supabase
    .from("project_templates")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: text(formData, "description"),
      blueprint: { tasks: [], milestones: [] },
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${templatesPath()}?error=create-failed`);
  }

  revalidatePath(templatesPath());
  redirect(templatePath(data.id as string));
}

export async function deleteTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect(templatesPath());
  }

  await supabase
    .from("project_templates")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  revalidatePath(templatesPath());
  redirect(templatesPath());
}

export async function saveProjectAsTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const projectId = text(formData, "project_id");
  if (!projectId) {
    redirect(`${templatesPath()}?error=missing-project`);
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name, description, start_date")
    .eq("id", projectId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (projectError || !project) {
    redirect(`${templatesPath()}?error=project-not-found`);
  }

  // Top-level tasks only (subtasks stay out of the blueprint), in board
  // order. Offsets are measured from the project's start date.
  const { data: taskRows } = await supabase
    .from("tasks")
    .select("title, description, priority, estimate_minutes, due_date")
    .eq("workspace_id", context.workspace.id)
    .eq("project_id", projectId)
    .is("parent_id", null)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  // The milestones table arrives with the same migration as templates;
  // a failed read simply means the project has none recorded yet.
  const { data: milestoneRows } = await supabase
    .from("project_milestones")
    .select("name, due_date")
    .eq("workspace_id", context.workspace.id)
    .eq("project_id", projectId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const startDate = (project.start_date as string | null) ?? null;

  const blueprint: Blueprint = {
    tasks: (taskRows ?? []).map((task) => ({
      title: task.title as string,
      description: (task.description as string | null) ?? null,
      priority: taskPriority(task.priority as string | null),
      estimate_minutes: (task.estimate_minutes as number | null) ?? null,
      offset_days: offsetDaysBetween(
        startDate,
        (task.due_date as string | null) ?? null
      ),
      // Only top-level tasks are copied (see the query above), so
      // their subtasks are not part of this snapshot.
      subtasks: [],
    })),
    milestones: (milestoneRows ?? []).map((milestone) => ({
      name: milestone.name as string,
      offset_days: offsetDaysBetween(
        startDate,
        (milestone.due_date as string | null) ?? null
      ),
    })),
  };

  const { data, error } = await supabase
    .from("project_templates")
    .insert({
      workspace_id: context.workspace.id,
      name: text(formData, "name") ?? `${project.name as string} template`,
      description:
        text(formData, "description") ??
        (project.description as string | null) ??
        null,
      blueprint,
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${templatesPath()}?error=create-failed`);
  }

  revalidatePath(templatesPath());
  redirect(templatePath(data.id as string));
}

export async function updateTemplateInfo(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  const name = text(formData, "name");
  if (!id) {
    redirect(templatesPath());
  }
  if (!name) {
    redirect(`${templatePath(id)}?error=missing-name`);
  }

  const { error } = await supabase
    .from("project_templates")
    .update({ name, description: text(formData, "description") })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${templatePath(id)}?error=update-failed`);
  }

  revalidatePath(templatesPath());
  revalidatePath(templatePath(id));
  redirect(templatePath(id));
}

export async function addBlueprintTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const title = text(formData, "title");
  if (!templateId) {
    redirect(templatesPath());
  }
  if (!title) {
    redirect(`${templatePath(templateId)}?error=missing-task-title`);
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  template.blueprint.tasks.push({
    title,
    description: text(formData, "description"),
    priority: taskPriority(text(formData, "priority")),
    estimate_minutes: intOrNull(text(formData, "estimate_minutes")),
    offset_days: intOr(text(formData, "offset_days"), 0),
    subtasks: [],
  });

  const saved = await saveBlueprint(
    supabase,
    context.workspace.id,
    templateId,
    template.blueprint
  );
  if (!saved) {
    redirect(`${templatePath(templateId)}?error=update-failed`);
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

export async function removeBlueprintTask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const index = intOr(text(formData, "index"), -1, -1);
  if (!templateId) {
    redirect(templatesPath());
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  if (index >= 0 && index < template.blueprint.tasks.length) {
    template.blueprint.tasks.splice(index, 1);
    await saveBlueprint(
      supabase,
      context.workspace.id,
      templateId,
      template.blueprint
    );
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

export async function addBlueprintSubtask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const index = intOr(text(formData, "index"), -1, -1);
  const title = text(formData, "title");
  if (!templateId) {
    redirect(templatesPath());
  }
  if (!title) {
    redirect(`${templatePath(templateId)}?error=missing-subtask-title`);
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  const task = template.blueprint.tasks[index];
  if (!task) {
    redirect(templatePath(templateId));
  }
  task.subtasks.push({ title });

  const saved = await saveBlueprint(
    supabase,
    context.workspace.id,
    templateId,
    template.blueprint
  );
  if (!saved) {
    redirect(`${templatePath(templateId)}?error=update-failed`);
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

export async function removeBlueprintSubtask(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const index = intOr(text(formData, "index"), -1, -1);
  const subIndex = intOr(text(formData, "sub_index"), -1, -1);
  if (!templateId) {
    redirect(templatesPath());
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  const task = template.blueprint.tasks[index];
  if (task && subIndex >= 0 && subIndex < task.subtasks.length) {
    task.subtasks.splice(subIndex, 1);
    await saveBlueprint(
      supabase,
      context.workspace.id,
      templateId,
      template.blueprint
    );
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

/** Copy a template (row + blueprint JSON) in the same workspace. */
export async function duplicateTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect(templatesPath());
  }

  const { data: source, error: loadError } = await supabase
    .from("project_templates")
    .select("name, description, blueprint")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (loadError || !source) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  const { data, error } = await supabase
    .from("project_templates")
    .insert({
      workspace_id: context.workspace.id,
      name: `${source.name as string} copy`,
      description: (source.description as string | null) ?? null,
      // parseBlueprint normalises the JSON (and keeps subtasks) so
      // the copy is a valid blueprint even for a legacy row.
      blueprint: parseBlueprint(source.blueprint),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(`${templatesPath()}?error=create-failed`);
  }

  revalidatePath(templatesPath());
  redirect(templatePath(data.id as string));
}

export async function addBlueprintMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const name = text(formData, "name");
  if (!templateId) {
    redirect(templatesPath());
  }
  if (!name) {
    redirect(`${templatePath(templateId)}?error=missing-milestone-name`);
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  template.blueprint.milestones.push({
    name,
    offset_days: intOr(text(formData, "offset_days"), 0),
  });

  const saved = await saveBlueprint(
    supabase,
    context.workspace.id,
    templateId,
    template.blueprint
  );
  if (!saved) {
    redirect(`${templatePath(templateId)}?error=update-failed`);
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

export async function removeBlueprintMilestone(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  const index = intOr(text(formData, "index"), -1, -1);
  if (!templateId) {
    redirect(templatesPath());
  }

  const template = await loadTemplate(
    supabase,
    context.workspace.id,
    templateId
  );
  if (!template) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  if (index >= 0 && index < template.blueprint.milestones.length) {
    template.blueprint.milestones.splice(index, 1);
    await saveBlueprint(
      supabase,
      context.workspace.id,
      templateId,
      template.blueprint
    );
  }

  revalidatePath(templatePath(templateId));
  redirect(templatePath(templateId));
}

export async function createProjectFromTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const templateId = text(formData, "template_id");
  if (!templateId) {
    redirect(templatesPath());
  }

  const { data: templateRow, error: templateError } = await supabase
    .from("project_templates")
    .select("id, name, description, blueprint")
    .eq("id", templateId)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (templateError || !templateRow) {
    redirect(`${templatesPath()}?error=not-live`);
  }

  const blueprint = parseBlueprint(templateRow.blueprint);
  const startDate = text(formData, "start_date");
  const name =
    text(formData, "name") ?? (templateRow.name as string) ?? "New project";

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .insert({
      workspace_id: context.workspace.id,
      name,
      description: (templateRow.description as string | null) ?? null,
      company_id: text(formData, "company_id"),
      status: "planning",
      start_date: startDate,
    })
    .select("id")
    .single();

  if (projectError || !project) {
    redirect(`${templatePath(templateId)}?error=project-create-failed`);
  }

  const projectId = project.id as string;

  // Automation: a project created from a template is still a project
  // creation. (Its blueprint tasks do not emit individually — that
  // would flood workflows for a single user action.)
  await emitAutomationEvent(supabase, {
    workspaceId: context.workspace.id,
    userId: context.userId,
    trigger: "project_created",
    entityType: "project",
    entityId: projectId,
  });

  // Tasks land in blueprint order; due dates are start + offset when a
  // start date was given (offset 0 therefore means "due on day one").
  if (blueprint.tasks.length > 0) {
    const { data: insertedTasks, error: tasksError } = await supabase
      .from("tasks")
      .insert(
        blueprint.tasks.map((task, index) => ({
          workspace_id: context.workspace.id,
          project_id: projectId,
          title: task.title,
          description: task.description,
          status: "todo",
          priority: task.priority,
          estimate_minutes: task.estimate_minutes,
          position: index,
          due_date: startDate
            ? addDaysToDate(startDate, task.offset_days)
            : null,
        }))
      )
      .select("id");
    if (tasksError || !insertedTasks) {
      redirect(`${templatePath(templateId)}?error=tasks-create-failed`);
    }

    // Blueprint subtasks become real subtasks under their created
    // parent task (insert returns rows in blueprint order), status
    // todo, sharing the parent's due-date rule.
    const subtaskRows: Record<string, unknown>[] = [];
    blueprint.tasks.forEach((task, index) => {
      const parent = insertedTasks[index];
      if (!parent) return;
      task.subtasks.forEach((subtask, subIndex) => {
        subtaskRows.push({
          workspace_id: context.workspace.id,
          project_id: projectId,
          parent_id: parent.id as string,
          title: subtask.title,
          description: null,
          status: "todo",
          priority: "medium",
          estimate_minutes: null,
          position: subIndex,
          due_date: startDate
            ? addDaysToDate(startDate, task.offset_days)
            : null,
        });
      });
    });
    if (subtaskRows.length > 0) {
      const { error: subtasksError } = await supabase
        .from("tasks")
        .insert(subtaskRows);
      if (subtasksError) {
        redirect(
          `${templatePath(templateId)}?error=subtasks-create-failed`
        );
      }
    }
  }

  if (blueprint.milestones.length > 0) {
    const { error: milestonesError } = await supabase
      .from("project_milestones")
      .insert(
        blueprint.milestones.map((milestone, index) => ({
          workspace_id: context.workspace.id,
          project_id: projectId,
          name: milestone.name,
          position: index,
          due_date: startDate
            ? addDaysToDate(startDate, milestone.offset_days)
            : null,
        }))
      );
    if (milestonesError) {
      redirect(`${templatePath(templateId)}?error=milestones-create-failed`);
    }
  }

  revalidatePath("/control/projects");
  revalidatePath("/control/projects/milestones");
  redirect(`/control/projects/${projectId}`);
}
