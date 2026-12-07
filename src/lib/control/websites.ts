import { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type CountMaps = {
  pageViews: Map<string, number>;
  formSubmissions: Map<string, number>;
  funnelSteps: Map<string, number>;
};

function countMap(value: unknown): Map<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return new Map();
  }
  return new Map(
    Object.entries(value).map(([id, raw]) => [id, Number(raw) || 0]),
  );
}

/**
 * Load only the small per-record totals the Websites lists render.
 * The RPC aggregates under Postgres while SECURITY INVOKER preserves
 * Supabase RLS. Scoped query fallbacks keep older databases usable until
 * the aggregate migration has been applied.
 */
export async function loadWebsiteCounts(
  supabase: SupabaseServerClient,
  workspaceId: string,
  ids: { pageIds?: string[]; formIds?: string[]; funnelIds?: string[] },
): Promise<CountMaps> {
  const pageIds = ids.pageIds ?? [];
  const formIds = ids.formIds ?? [];
  const funnelIds = ids.funnelIds ?? [];
  const empty: CountMaps = {
    pageViews: new Map(),
    formSubmissions: new Map(),
    funnelSteps: new Map(),
  };

  if (pageIds.length + formIds.length + funnelIds.length === 0) return empty;

  const { data, error } = await supabase.rpc("get_website_section_counts", {
    p_workspace_id: workspaceId,
    p_site_page_ids: pageIds,
    p_form_ids: formIds,
    p_funnel_ids: funnelIds,
  });

  if (!error && data && typeof data === "object" && !Array.isArray(data)) {
    const counts = data as Record<string, unknown>;
    return {
      pageViews: countMap(counts.pageViews),
      formSubmissions: countMap(counts.formSubmissions),
      funnelSteps: countMap(counts.funnelSteps),
    };
  }

  const [views, submissions, steps] = await Promise.all([
    pageIds.length
      ? supabase
          .from("page_views")
          .select("site_page_id")
          .eq("workspace_id", workspaceId)
          .in("site_page_id", pageIds)
      : Promise.resolve({ data: [] as { site_page_id: string | null }[] }),
    formIds.length
      ? supabase
          .from("form_submissions")
          .select("form_id")
          .eq("workspace_id", workspaceId)
          .in("form_id", formIds)
      : Promise.resolve({ data: [] as { form_id: string }[] }),
    funnelIds.length
      ? supabase
          .from("funnel_steps")
          .select("funnel_id")
          .eq("workspace_id", workspaceId)
          .in("funnel_id", funnelIds)
      : Promise.resolve({ data: [] as { funnel_id: string }[] }),
  ]);

  for (const row of views.data ?? []) {
    if (row.site_page_id) {
      empty.pageViews.set(
        row.site_page_id,
        (empty.pageViews.get(row.site_page_id) ?? 0) + 1,
      );
    }
  }
  for (const row of submissions.data ?? []) {
    empty.formSubmissions.set(
      row.form_id,
      (empty.formSubmissions.get(row.form_id) ?? 0) + 1,
    );
  }
  for (const row of steps.data ?? []) {
    empty.funnelSteps.set(
      row.funnel_id,
      (empty.funnelSteps.get(row.funnel_id) ?? 0) + 1,
    );
  }

  return empty;
}
