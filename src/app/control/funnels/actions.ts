"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { parseSections } from "@/lib/control/sections";
import { createClient } from "@/lib/supabase/server";
import { slugifySlug, type SiteTheme } from "@/types/control/pages";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

function parseTheme(formData: FormData): SiteTheme {
  const color = text(formData, "primary_color");
  return color ? { primary_color: color } : {};
}

export async function createFunnel(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const name = text(formData, "name");
  if (!name) {
    redirect("/control/funnels?error=missing-name");
  }

  const slug = slugifySlug(text(formData, "slug") ?? name);

  const { data, error } = await supabase
    .from("funnels")
    .insert({
      workspace_id: context.workspace.id,
      name,
      slug,
      theme: parseTheme(formData),
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(
      isUniqueViolation(error)
        ? "/control/funnels?error=slug-taken"
        : "/control/funnels?error=create-failed"
    );
  }

  // Every funnel starts with a Landing step and a Thank you step.
  const { error: stepsError } = await supabase.from("funnel_steps").insert([
    {
      workspace_id: context.workspace.id,
      funnel_id: data.id,
      name: "Landing",
      sort_order: 0,
      sections: [
        {
          id: "step-hero",
          type: "hero",
          props: {
            headline: name,
            subheadline: "",
            cta_text: "",
            cta_url: "",
          },
        },
      ],
    },
    {
      workspace_id: context.workspace.id,
      funnel_id: data.id,
      name: "Thank you",
      sort_order: 1,
      sections: [
        {
          id: "step-thanks",
          type: "richtext",
          props: {
            heading: "Thank you",
            body: "We've received your request and will be in touch shortly.",
          },
        },
      ],
    },
  ]);

  if (stepsError) {
    redirect("/control/funnels?error=create-failed");
  }

  revalidatePath("/control/funnels");
  redirect(`/control/funnels/${data.id}`);
}

export async function updateFunnel(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/funnels?error=missing-id");
  }

  const name = text(formData, "name");
  if (!name) {
    redirect(`/control/funnels/${id}?error=missing-name`);
  }

  const slug = slugifySlug(text(formData, "slug") ?? name);

  const { error } = await supabase
    .from("funnels")
    .update({
      name,
      slug,
      theme: parseTheme(formData),
      is_published: formData.get("is_published") === "on",
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(
      isUniqueViolation(error)
        ? `/control/funnels/${id}?error=slug-taken`
        : `/control/funnels/${id}?error=update-failed`
    );
  }

  revalidatePath("/control/funnels");
  revalidatePath(`/control/funnels/${id}`);
  redirect(`/control/funnels/${id}?saved=1`);
}

export async function deleteFunnel(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/funnels");
  }

  const { error } = await supabase
    .from("funnels")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/funnels/${id}?error=delete-failed`);
  }

  revalidatePath("/control/funnels");
  redirect("/control/funnels");
}

export async function addStep(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const funnelId = text(formData, "funnel_id");
  const name = text(formData, "name");
  if (!funnelId || !name) {
    redirect("/control/funnels?error=missing-fields");
  }

  const { data: lastStep } = await supabase
    .from("funnel_steps")
    .select("sort_order")
    .eq("funnel_id", funnelId)
    .eq("workspace_id", context.workspace.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("funnel_steps").insert({
    workspace_id: context.workspace.id,
    funnel_id: funnelId,
    name,
    sort_order: (lastStep?.sort_order ?? -1) + 1,
    sections: [],
  });

  if (error) {
    redirect(`/control/funnels/${funnelId}?error=update-failed`);
  }

  revalidatePath(`/control/funnels/${funnelId}`);
  redirect(`/control/funnels/${funnelId}?saved=1`);
}

export async function renameStep(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const stepId = text(formData, "step_id");
  const funnelId = text(formData, "funnel_id");
  const name = text(formData, "name");
  if (!stepId || !funnelId || !name) {
    redirect("/control/funnels?error=missing-fields");
  }

  const { error } = await supabase
    .from("funnel_steps")
    .update({ name })
    .eq("id", stepId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/funnels/${funnelId}?error=update-failed`);
  }

  revalidatePath(`/control/funnels/${funnelId}`);
  redirect(`/control/funnels/${funnelId}?saved=1`);
}

export async function deleteStep(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const stepId = text(formData, "step_id");
  const funnelId = text(formData, "funnel_id");
  if (!stepId || !funnelId) {
    redirect("/control/funnels");
  }

  const { error } = await supabase
    .from("funnel_steps")
    .delete()
    .eq("id", stepId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/funnels/${funnelId}?error=delete-failed`);
  }

  revalidatePath(`/control/funnels/${funnelId}`);
  redirect(`/control/funnels/${funnelId}?saved=1`);
}

export async function moveStep(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const stepId = text(formData, "step_id");
  const funnelId = text(formData, "funnel_id");
  const direction = text(formData, "direction") === "down" ? 1 : -1;
  if (!stepId || !funnelId) {
    redirect("/control/funnels");
  }

  const { data: steps } = await supabase
    .from("funnel_steps")
    .select("id, sort_order")
    .eq("funnel_id", funnelId)
    .eq("workspace_id", context.workspace.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const list = steps ?? [];
  const index = list.findIndex((step) => step.id === stepId);
  const target = index + direction;
  if (index >= 0 && target >= 0 && target < list.length) {
    const current = list[index];
    const neighbour = list[target];
    const [currentUpdate, neighbourUpdate] = await Promise.all([
      supabase
        .from("funnel_steps")
        .update({ sort_order: neighbour.sort_order })
        .eq("id", current.id)
        .eq("workspace_id", context.workspace.id),
      supabase
        .from("funnel_steps")
        .update({ sort_order: current.sort_order })
        .eq("id", neighbour.id)
        .eq("workspace_id", context.workspace.id),
    ]);
    if (currentUpdate.error || neighbourUpdate.error) {
      redirect(`/control/funnels/${funnelId}?error=update-failed`);
    }
  }

  revalidatePath(`/control/funnels/${funnelId}`);
  redirect(`/control/funnels/${funnelId}?saved=1`);
}

export async function updateStepSections(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const stepId = text(formData, "step_id");
  const funnelId = text(formData, "funnel_id");
  if (!stepId || !funnelId) {
    redirect("/control/funnels?error=missing-fields");
  }

  const { error } = await supabase
    .from("funnel_steps")
    .update({ sections: parseSections(text(formData, "sections_json")) })
    .eq("id", stepId)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/funnels/${funnelId}?error=update-failed`);
  }

  revalidatePath(`/control/funnels/${funnelId}`);
  redirect(`/control/funnels/${funnelId}?saved=1`);
}
