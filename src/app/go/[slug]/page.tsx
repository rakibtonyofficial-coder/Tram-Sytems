import type { CSSProperties } from "react";
import { createClient } from "@/lib/supabase/server";
import { propText, type PublicFunnel } from "@/types/control/pages";
import type { PublicForm } from "@/types/control/forms";
import FunnelViewer from "./funnel-viewer";
import styles from "./go.module.css";

// Public route: the funnel definition comes from the
// get_public_funnel RPC on every request (no table access).
export const instant = false;

export default async function PublicFunnelRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_public_funnel", { p_slug: slug });
  const funnel = (data ?? null) as PublicFunnel | null;

  if (!funnel) {
    return (
      <main className={styles.shell}>
        <div className={styles.notAvailable}>
          <h1>This page is not available</h1>
          <p>
            The link may be wrong, or the funnel has not been published yet.
            If you were sent this link by a business, please contact them
            directly.
          </p>
        </div>
      </main>
    );
  }

  const steps = Array.isArray(funnel.steps) ? funnel.steps : [];

  // Resolve every embedded form across all steps via the forms RPC.
  const formIds = Array.from(
    new Set(
      steps.flatMap((step) =>
        (Array.isArray(step.sections) ? step.sections : [])
          .filter((section) => section.type === "form")
          .map((section) => propText(section.props, "form_id"))
          .filter(Boolean)
      )
    )
  );
  const formsById: Record<string, PublicForm | null> = {};
  await Promise.all(
    formIds.map(async (formId) => {
      const { data: formData } = await supabase.rpc("get_public_form", {
        p_form_id: formId,
      });
      formsById[formId] = (formData ?? null) as PublicForm | null;
    })
  );

  const accent = funnel.theme?.primary_color || "#ef4444";

  return (
    <main
      className={styles.shell}
      style={{ "--accent": accent } as CSSProperties}
    >
      <header className={styles.siteHeader}>{funnel.name}</header>
      <FunnelViewer funnel={funnel} formsById={formsById} />
    </main>
  );
}
