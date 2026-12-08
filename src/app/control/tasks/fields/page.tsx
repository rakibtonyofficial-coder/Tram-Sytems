import { SlidersHorizontal } from "lucide-react";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import ui from "../../ui/ui.module.css";
import TasksViewBar from "../../ui/tasks-view-bar";
import TaskFieldsManager from "./task-fields-manager";

export const instant = false;

export default async function TaskFieldsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const [{ data: taskTypes, error: typeError }, { data: fields, error: fieldError }] =
    await Promise.all([
      supabase
        .from("task_types")
        .select("id, name, color")
        .eq("workspace_id", context.workspace.id)
        .order("position", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("task_custom_field_definitions")
        .select("id, name, field_type, task_type_id, options")
        .eq("workspace_id", context.workspace.id)
        .order("position", { ascending: true })
        .order("name", { ascending: true }),
    ]);
  if (typeError || fieldError) {
    console.error("Task fields schema read failed", {
      taskTypes: typeError?.message,
      customFields: fieldError?.message,
    });
  }
  const canManage = ["owner", "admin", "manager"].includes(context.role);

  return (
    <div className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <SlidersHorizontal size={19} aria-hidden />
          </span>
          <h1 className={ui.pageHeadTitle}>Task Fields</h1>
        </div>
      </header>
      <TasksViewBar />
      {typeError || fieldError ? (
        <div className={ui.notice}>
          Apply the task fields migration in Supabase to enable this page.
        </div>
      ) : (
        <>
          {(params.saved || params.error) && (
            <div className={ui.notice}>
              {params.error
                ? "That change could not be saved. Check that names are unique and try again."
                : "Your task setup has been saved."}
            </div>
          )}
          <TaskFieldsManager
            taskTypes={(taskTypes ?? []) as { id: string; name: string; color: string }[]}
            fields={(fields ?? []).map((field) => ({
              id: field.id as string,
              name: field.name as string,
              fieldType: field.field_type as string,
              taskTypeId: field.task_type_id as string | null,
              options: Array.isArray(field.options) ? field.options as string[] : [],
            }))}
            canManage={canManage}
          />
        </>
      )}
    </div>
  );
}
