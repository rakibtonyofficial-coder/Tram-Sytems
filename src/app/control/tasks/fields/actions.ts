"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { TaskCustomFieldType } from "@/types/control/task-view";

const PAGE = "/control/tasks/fields";
const FIELD_TYPES: TaskCustomFieldType[] = [
  "text",
  "number",
  "date",
  "checkbox",
  "dropdown",
  "multi_select",
  "url",
  "email",
  "phone",
];

function value(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

async function canManage() {
  const context = await getWorkspaceContext();
  if (!(["owner", "admin", "manager"] as string[]).includes(context.role)) {
    throw new Error("Only workspace managers can edit task types and fields.");
  }
  return context;
}

export async function createTaskType(formData: FormData) {
  const context = await canManage();
  const name = value(formData, "name").slice(0, 60);
  const color = value(formData, "color");
  if (!name) return;
  const { error } = await (await createClient()).from("task_types").insert({
    workspace_id: context.workspace.id,
    name,
    color: /^#[\da-f]{6}$/i.test(color) ? color : "#D92D20",
  });
  if (error) redirect(`${PAGE}?error=task-type`);
  revalidatePath(PAGE);
  revalidatePath("/control/tasks");
  revalidatePath("/control/tasks/team");
  revalidatePath("/control/tasks/board");
  revalidatePath("/control/tasks/calendar");
  redirect(`${PAGE}?saved=type`);
}

export async function deleteTaskType(formData: FormData) {
  const context = await canManage();
  const id = value(formData, "id");
  if (!id) return;
  const { error } = await (await createClient())
    .from("task_types")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);
  if (error) redirect(`${PAGE}?error=remove-type`);
  revalidatePath(PAGE);
  revalidatePath("/control/tasks");
  revalidatePath("/control/tasks/team");
  revalidatePath("/control/tasks/board");
  revalidatePath("/control/tasks/calendar");
  redirect(`${PAGE}?saved=type-removed`);
}

export async function createTaskCustomField(formData: FormData) {
  const context = await canManage();
  const name = value(formData, "name").slice(0, 80);
  const type = value(formData, "field_type") as TaskCustomFieldType;
  const taskTypeId = value(formData, "task_type_id") || null;
  if (!name || !FIELD_TYPES.includes(type)) return;
  const options = type === "dropdown" || type === "multi_select"
    ? value(formData, "options")
        .split(/\r?\n/)
        .map((item) => item.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 50)
    : [];
  if ((type === "dropdown" || type === "multi_select") && options.length === 0) return;
  const { error } = await (await createClient()).from("task_custom_field_definitions").insert({
    workspace_id: context.workspace.id,
    name,
    field_type: type,
    task_type_id: taskTypeId,
    options,
  });
  if (error) redirect(`${PAGE}?error=custom-field`);
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=field`);
}

export async function deleteTaskCustomField(formData: FormData) {
  const context = await canManage();
  const id = value(formData, "id");
  if (!id) return;
  const { error } = await (await createClient())
    .from("task_custom_field_definitions")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);
  if (error) redirect(`${PAGE}?error=remove-field`);
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=field-removed`);
}
