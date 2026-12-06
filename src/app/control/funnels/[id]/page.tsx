import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Funnel, FunnelStep } from "@/types/control/pages";
import CrmHeader from "../../crm/crm-header";
import {
  addStep,
  deleteFunnel,
  deleteStep,
  moveStep,
  renameStep,
  updateFunnel,
  updateStepSections,
} from "../actions";
import SectionEditor, { type FormOption } from "../../pages/section-editor";
import styles from "../../crm/crm.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "slug-taken":
    "That URL slug is already in use. Slugs must be unique across every site, page and funnel, so please pick a different one.",
  "missing-name": "Please give the funnel a name.",
};

export default async function FunnelEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const { data: funnelData } = await supabase
    .from("funnels")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", context.workspace.id)
    .maybeSingle();

  if (!funnelData) notFound();
  const funnel = funnelData as Funnel;

  const { data: stepsData } = await supabase
    .from("funnel_steps")
    .select("*")
    .eq("funnel_id", id)
    .eq("workspace_id", context.workspace.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const steps = (stepsData ?? []) as FunnelStep[];

  const { data: formsData } = await supabase
    .from("forms")
    .select("id, name")
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const forms = (formsData ?? []) as FormOption[];

  return (
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Websites"
        title={funnel.name}
        subtitle={`Funnel in ${context.workspace.name} · ${steps.length} step${steps.length === 1 ? "" : "s"}`}
      />

      {query.error && (
        <div className={styles.notice}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong saving that funnel. Please check the fields and try again."}
        </div>
      )}
      {query.saved && (
        <div
          className={styles.notice}
          style={{
            borderColor: "rgba(74, 222, 128, 0.35)",
            background: "rgba(74, 222, 128, 0.08)",
            color: "#bbf7d0",
          }}
        >
          Funnel saved.
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <span className={styles.badge}>
            {funnel.is_published ? "Published" : "Draft"}
          </span>
          {funnel.is_published ? (
            <>
              <span className={styles.muted}>Public link:</span>
              <input
                className={styles.input}
                readOnly
                value={`/go/${funnel.slug}`}
                style={{ width: 220 }}
                aria-label="Public funnel link"
              />
            </>
          ) : (
            <span className={styles.muted}>
              Publish the funnel to make the public link work.
            </span>
          )}
          <Link href="/control/funnels" className={styles.muted} style={{ marginLeft: "auto" }}>
            ← All funnels
          </Link>
        </div>

        <form action={updateFunnel}>
          <input type="hidden" name="id" value={funnel.id} />
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Funnel name *
              <input
                className={styles.input}
                name="name"
                defaultValue={funnel.name}
                required
              />
            </label>
            <label className={styles.field}>
              Slug *
              <input
                className={styles.input}
                name="slug"
                defaultValue={funnel.slug}
                required
              />
            </label>
            <label className={styles.field}>
              Primary colour
              <input
                className={styles.input}
                name="primary_color"
                defaultValue={funnel.theme?.primary_color ?? ""}
                placeholder="#8b5cf6"
              />
            </label>
          </div>
          <div className={styles.toolbar}>
            <label
              className={styles.muted}
              style={{ display: "flex", gap: 6, alignItems: "center" }}
            >
              <input
                type="checkbox"
                name="is_published"
                defaultChecked={funnel.is_published}
              />
              Funnel is published
            </label>
            <button type="submit" className={styles.button}>
              Save funnel
            </button>
          </div>
        </form>
      </section>

      {steps.map((step, index) => (
        <section key={step.id} className={styles.panel}>
          <div className={styles.toolbar}>
            <h2 style={{ margin: 0 }}>
              Step {index + 1}: {step.name}
            </h2>
            <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <form action={moveStep}>
                <input type="hidden" name="step_id" value={step.id} />
                <input type="hidden" name="funnel_id" value={funnel.id} />
                <input type="hidden" name="direction" value="up" />
                <button
                  type="submit"
                  className={styles.buttonSecondary}
                  disabled={index === 0}
                >
                  ↑ Move up
                </button>
              </form>
              <form action={moveStep}>
                <input type="hidden" name="step_id" value={step.id} />
                <input type="hidden" name="funnel_id" value={funnel.id} />
                <input type="hidden" name="direction" value="down" />
                <button
                  type="submit"
                  className={styles.buttonSecondary}
                  disabled={index === steps.length - 1}
                >
                  ↓ Move down
                </button>
              </form>
              <form action={deleteStep}>
                <input type="hidden" name="step_id" value={step.id} />
                <input type="hidden" name="funnel_id" value={funnel.id} />
                <button type="submit" className={styles.buttonSecondary}>
                  Delete step
                </button>
              </form>
            </span>
          </div>

          <form action={renameStep} style={{ marginBottom: 14 }}>
            <input type="hidden" name="step_id" value={step.id} />
            <input type="hidden" name="funnel_id" value={funnel.id} />
            <div className={styles.toolbar}>
              <input
                className={styles.input}
                name="name"
                defaultValue={step.name}
                aria-label="Step name"
                style={{ flex: "1 1 200px" }}
              />
              <button type="submit" className={styles.buttonSecondary}>
                Rename step
              </button>
            </div>
          </form>

          <form action={updateStepSections}>
            <input type="hidden" name="step_id" value={step.id} />
            <input type="hidden" name="funnel_id" value={funnel.id} />
            <SectionEditor
              initialSections={Array.isArray(step.sections) ? step.sections : []}
              forms={forms}
            />
            <div style={{ marginTop: 14 }}>
              <button type="submit" className={styles.button}>
                Save step content
              </button>
            </div>
          </form>
        </section>
      ))}

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Add a step</h2>
        <form action={addStep}>
          <input type="hidden" name="funnel_id" value={funnel.id} />
          <div className={styles.toolbar}>
            <input
              className={styles.input}
              name="name"
              placeholder="Step name, e.g. Checkout or Upsell"
              required
              style={{ flex: "1 1 220px" }}
            />
            <button type="submit" className={styles.button}>
              Add step
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Danger zone</h2>
        <p className={styles.muted}>
          Deleting this funnel also deletes all of its steps and view history.
        </p>
        <form action={deleteFunnel}>
          <input type="hidden" name="id" value={funnel.id} />
          <button type="submit" className={styles.buttonSecondary}>
            Delete funnel
          </button>
        </form>
      </section>
    </main>
  );
}
