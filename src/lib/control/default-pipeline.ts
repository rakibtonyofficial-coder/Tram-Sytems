import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

// The six stages every default pipeline starts with — identical
// names, order, probabilities and colours to the ones the Sales
// pipelines module seeds in createPipeline
// (src/app/control/sales/pipelines/actions.ts) and to the CRM
// foundation migration's seed, so a pipeline created at workspace
// birth behaves exactly like one created later (including Won/Lost
// status sync on the board, which keys off the stage names).
const DEFAULT_STAGES: { name: string; probability: number; color: string }[] = [
  { name: "New Lead", probability: 10, color: "purple" },
  { name: "Qualified", probability: 25, color: "purple" },
  { name: "Proposal", probability: 50, color: "purple" },
  { name: "Negotiation", probability: 75, color: "amber" },
  { name: "Won", probability: 100, color: "green" },
  { name: "Lost", probability: 0, color: "red" },
];

/**
 * Find the id of the workspace with this slug. The create_workspace
 * RPC returns nothing usable, so after a successful creation the new
 * workspace is looked up by its (unique) slug. Returns null on any
 * failure — callers treat seeding/activation as best-effort.
 */
export async function findWorkspaceIdBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<string | null> {
  try {
    const { data } = await supabase
      .from("workspaces")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Seed the default "Sales Pipeline" (marked is_default) with the
 * standard six stages for a freshly created workspace. Workspaces
 * created after the CRM foundation migration otherwise have NO
 * pipeline at all — the board is empty and lead conversion has
 * nowhere to land. Never throws: a seeding failure must not fail
 * workspace creation, so every error is swallowed (the workspace
 * matters more; a pipeline can still be created later from
 * Sales → Pipelines, which seeds the same stages).
 */
export async function seedDefaultPipeline(
  supabase: SupabaseClient,
  workspaceId: string,
  createdBy: string,
): Promise<void> {
  try {
    // Idempotent: never create a second default pipeline.
    const { data: existing } = await supabase
      .from("pipelines")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("is_default", true)
      .maybeSingle();
    if (existing) return;

    const { data: created, error } = await supabase
      .from("pipelines")
      .insert({
        workspace_id: workspaceId,
        name: "Sales Pipeline",
        description: "Default sales pipeline",
        is_default: true,
        position: 0,
        created_by: createdBy,
      })
      .select("id")
      .single();

    if (error || !created) return;

    const pipelineId = (created as { id: string }).id;

    // Same colour fallback as createPipeline: try with colour
    // first; if the colour column is unavailable, retry with the
    // base columns.
    const baseStages = DEFAULT_STAGES.map((stage, index) => ({
      workspace_id: workspaceId,
      pipeline_id: pipelineId,
      name: stage.name,
      position: index,
      probability: stage.probability,
    }));
    const withColor = baseStages.map((stage, index) => ({
      ...stage,
      color: DEFAULT_STAGES[index].color,
    }));
    const { error: colorError } = await supabase
      .from("pipeline_stages")
      .insert(withColor);

    if (colorError) {
      await supabase.from("pipeline_stages").insert(baseStages);
    }
  } catch {
    // Best-effort only — see the doc comment above.
  }
}

/**
 * Make a workspace the active one, exactly as the profile-menu
 * switcher does (switchWorkspaceAction in
 * src/app/control/ui/account-actions.ts): same cookie name and
 * options. Used right after workspace creation so the user lands
 * in the workspace they just made instead of whichever workspace
 * happened to be active before.
 */
export async function activateWorkspaceCookie(
  workspaceId: string,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set("tc_active_workspace", workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
