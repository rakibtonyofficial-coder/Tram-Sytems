import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Funnel, FunnelStep } from "@/types/control/pages";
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
import ui from "../../ui/ui.module.css";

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

  // Funnel, steps and form options are all keyed by ids known up
  // front, so they load in ONE parallel wave with narrowed selects
  // (previously three sequential select("*") round trips).
  const [funnelResult, stepsResult, formsResult] = await Promise.all([
    supabase
      .from("funnels")
      .select("id, workspace_id, name, slug, theme, is_published, created_by, created_at, updated_at")
      .eq("id", id)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle(),
    supabase
      .from("funnel_steps")
      .select("id, workspace_id, funnel_id, name, sections, sort_order, created_by, created_at, updated_at")
      .eq("funnel_id", id)
      .eq("workspace_id", context.workspace.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("forms")
      .select("id, name")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (!funnelResult.data) notFound();
  const funnel = funnelResult.data as Funnel;
  const steps = (stepsResult.data ?? []) as FunnelStep[];
  const forms = (formsResult.data ?? []) as FormOption[];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Websites</p>
          <h1 className={ui.title}>{funnel.name}</h1>
          <p className={ui.subtitle}>
            {`Funnel in ${context.workspace.name} · ${steps.length} step${steps.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/funnels" className={ui.btnGhost}>
            ← All funnels
          </Link>
        </div>
      </header>

      {query.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[query.error] ??
            "Something went wrong saving that funnel. Please check the fields and try again."}
        </div>
      )}
      {query.saved && (
        <div
          className={ui.notice}
          style={{
            borderColor: "rgba(18, 128, 92, 0.35)",
            background: "rgba(18, 128, 92, 0.08)",
            color: "#12805C",
          }}
        >
          Funnel saved.
        </div>
      )}

      <section className={ui.panel}>
        <div className={ui.toolbar} style={{ marginBottom: 18 }}>
          {funnel.is_published ? (
            <span className={`${ui.badge} ${ui.badgeGreen}`}>Published</span>
          ) : (
            <span className={ui.badge}>Draft</span>
          )}
          {funnel.is_published ? (
            <span className={ui.linkRow}>
              <span className={ui.cellMuted}>Public link:</span>
              <span className={ui.mono}>/go/{funnel.slug}</span>
            </span>
          ) : (
            <span className={ui.cellMuted}>
              Publish the funnel to make the public link work.
            </span>
          )}
        </div>

        <form action={updateFunnel} className={ui.form}>
          <input type="hidden" name="id" value={funnel.id} />
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Funnel name *</span>
              <input
                className={ui.input}
                name="name"
                defaultValue={funnel.name}
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Slug *</span>
              <input
                className={ui.input}
                name="slug"
                defaultValue={funnel.slug}
                required
              />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Primary colour</span>
              <input
                className={ui.input}
                name="primary_color"
                defaultValue={funnel.theme?.primary_color ?? ""}
                placeholder="#D92D20"
              />
            </label>
          </div>
          <div className={ui.toolbar}>
            <label className={ui.checkbox}>
              <input
                type="checkbox"
                name="is_published"
                defaultChecked={funnel.is_published}
              />
              Funnel is published
            </label>
            <span className={ui.grow} />
            <button type="submit" className={ui.btnPrimary}>
              Save funnel
            </button>
          </div>
        </form>
      </section>

      {steps.map((step, index) => (
        <section key={step.id} className={ui.panel}>
          <div className={ui.toolbar} style={{ marginBottom: 16 }}>
            <h2 className={ui.panelTitle} style={{ margin: 0 }}>
              Step {index + 1}: {step.name}
            </h2>
            <span className={ui.grow} />
            <form action={moveStep}>
              <input type="hidden" name="step_id" value={step.id} />
              <input type="hidden" name="funnel_id" value={funnel.id} />
              <input type="hidden" name="direction" value="up" />
              <button
                type="submit"
                className={`${ui.btnGhost} ${ui.btnSmall}`}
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
                className={`${ui.btnGhost} ${ui.btnSmall}`}
                disabled={index === steps.length - 1}
              >
                ↓ Move down
              </button>
            </form>
            <form action={deleteStep}>
              <input type="hidden" name="step_id" value={step.id} />
              <input type="hidden" name="funnel_id" value={funnel.id} />
              <button
                type="submit"
                className={`${ui.btnDanger} ${ui.btnSmall}`}
              >
                Delete step
              </button>
            </form>
          </div>

          <form action={renameStep} style={{ marginBottom: 16 }}>
            <input type="hidden" name="step_id" value={step.id} />
            <input type="hidden" name="funnel_id" value={funnel.id} />
            <div className={ui.toolbar}>
              <input
                className={`${ui.input} ${ui.grow}`}
                name="name"
                defaultValue={step.name}
                aria-label="Step name"
              />
              <button
                type="submit"
                className={`${ui.btnGhost} ${ui.btnSmall}`}
              >
                Rename step
              </button>
            </div>
          </form>

          <form action={updateStepSections} className={ui.form}>
            <input type="hidden" name="step_id" value={step.id} />
            <input type="hidden" name="funnel_id" value={funnel.id} />
            <SectionEditor
              initialSections={Array.isArray(step.sections) ? step.sections : []}
              forms={forms}
            />
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Save step content
              </button>
            </div>
          </form>
        </section>
      ))}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Add a step</h2>
        <p className={ui.panelHint}>
          New steps are appended to the end of the funnel.
        </p>
        <form action={addStep}>
          <input type="hidden" name="funnel_id" value={funnel.id} />
          <div className={ui.toolbar}>
            <input
              className={`${ui.input} ${ui.grow}`}
              name="name"
              placeholder="Step name, e.g. Checkout or Upsell"
              required
            />
            <button type="submit" className={ui.btnPrimary}>
              Add step
            </button>
          </div>
        </form>
      </section>

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Danger zone</h2>
        <p className={ui.panelHint}>
          Deleting this funnel also deletes all of its steps and view history.
        </p>
        <form action={deleteFunnel}>
          <input type="hidden" name="id" value={funnel.id} />
          <button type="submit" className={ui.btnDanger}>
            Delete funnel
          </button>
        </form>
      </section>
    </main>
  );
}
