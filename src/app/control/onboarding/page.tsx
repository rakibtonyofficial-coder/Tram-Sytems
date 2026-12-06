import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createWorkspace } from "./actions";
import { Building2, Sparkles } from "lucide-react";

// Authenticated route: reads the current session on every request, so it
// cannot be prerendered. Opt out of instant prerendering (Cache Components).
export const instant = false;

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/control/login");
  }

  const params = await searchParams;

  const errors: Record<string, string> = {
    "missing-fields": "Please complete both fields.",
    "invalid-slug": "Workspace URL must be at least 3 characters.",
    "creation-failed": "Could not create workspace. Try another URL.",
  };

  return (
    <main className="tc-onboarding">
      <div className="tc-onboarding-glow" />

      <section className="tc-onboarding-card">
        <div className="tc-onboarding-icon">
          <Building2 size={25} />
        </div>

        <div className="tc-onboarding-eyebrow">
          <Sparkles size={13} />
          YOUR WORKSPACE STARTS HERE
        </div>

        <h1>
          Build your
          <br />
          <span>command center.</span>
        </h1>

        <p className="tc-onboarding-description">
          Create your workspace to bring your clients, projects,
          operations and business intelligence together.
        </p>

        <form action={createWorkspace} className="tc-onboarding-form">
          <label htmlFor="workspace-name">Workspace name</label>
          <input
            id="workspace-name"
            name="name"
            placeholder="e.g. Tram Systems"
            defaultValue="Tram Systems"
            required
          />

          <label htmlFor="workspace-slug">Workspace URL</label>
          <div className="tc-onboarding-slug">
            <span>tramcontrol.com/</span>
            <input
              id="workspace-slug"
              name="slug"
              placeholder="tram-systems"
              defaultValue="tram-systems"
              required
            />
          </div>

          {params.error && (
            <p className="tc-onboarding-error">
              {errors[params.error] ?? "Something went wrong."}
            </p>
          )}

          <button type="submit">
            Create workspace
            <span>→</span>
          </button>
        </form>

        <div className="tc-onboarding-footer">
          PRIVATE WORKSPACE · OWNER ACCESS
        </div>
      </section>
    </main>
  );
}