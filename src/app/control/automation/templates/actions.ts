"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { WORKFLOW_TEMPLATES } from "./templates-data";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function installTemplate(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const slug = text(formData, "slug");
  const template = WORKFLOW_TEMPLATES.find((entry) => entry.slug === slug);
  if (!template) {
    redirect("/control/automation/templates?error=unknown-template");
  }

  // Name collisions get a numeric suffix — installing the
  // same template twice is allowed and never overwrites.
  const { data: existing } = await supabase
    .from("automation_workflows")
    .select("name")
    .eq("workspace_id", workspaceId)
    .like("name", `${template.name}%`);
  const taken = new Set(
    ((existing ?? []) as Array<{ name: string }>).map((row) => row.name),
  );
  let name = template.name;
  if (taken.has(name)) {
    let suffix = 2;
    while (taken.has(`${template.name} (${suffix})`)) suffix += 1;
    name = `${template.name} (${suffix})`;
  }

  const { data, error } = await supabase
    .from("automation_workflows")
    .insert({
      workspace_id: workspaceId,
      name,
      description: template.description,
      trigger_type: template.triggerType,
      trigger_config: template.triggerConfig,
      conditions: template.conditions,
      actions: template.actions,
      status: "draft",
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect("/control/automation/templates?error=install-failed");
  }

  revalidatePath("/control/automation/workflows");
  revalidatePath("/control/automation");
  redirect(`/control/automation/workflows/${data.id as string}?installed=1`);
}
