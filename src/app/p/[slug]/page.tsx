import type { CSSProperties } from "react";
import { createClient } from "@/lib/supabase/server";
import { propText, type PublicPage } from "@/types/control/pages";
import type { PublicForm } from "@/types/control/forms";
import SectionRenderer from "./sections";
import ViewTracker from "./view-tracker";
import styles from "./page.module.css";

// Public route: the page definition comes from the
// get_public_page RPC on every request (no table access).
export const instant = false;

export default async function PublicPageRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_public_page", { p_slug: slug });
  const page = (data ?? null) as PublicPage | null;

  if (!page) {
    return (
      <main className={styles.shell}>
        <div className={styles.notAvailable}>
          <h1>This page is not available</h1>
          <p>
            The link may be wrong, or the page has not been published yet. If
            you were sent this link by a business, please contact them directly.
          </p>
        </div>
      </main>
    );
  }

  const sections = Array.isArray(page.sections) ? page.sections : [];

  // Resolve every embedded form up front via the forms module RPC.
  const formIds = Array.from(
    new Set(
      sections
        .filter((section) => section.type === "form")
        .map((section) => propText(section.props, "form_id"))
        .filter(Boolean)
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

  const accent = page.theme?.primary_color || "#ef4444";

  return (
    <main
      className={styles.shell}
      style={{ "--accent": accent } as CSSProperties}
    >
      <ViewTracker pageId={page.id} />
      <header className={styles.siteHeader}>{page.site_name}</header>
      <SectionRenderer sections={sections} formsById={formsById} pageId={page.id} />
    </main>
  );
}
