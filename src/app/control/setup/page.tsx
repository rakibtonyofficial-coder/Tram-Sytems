
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createWorkspace } from "./actions";

// Authenticated route: reads the current session on every request, so it
// cannot be prerendered. Opt out of instant prerendering (Cache Components).
export const instant = false;

export default async function WorkspaceSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/control/login");

  const params = await searchParams;

  const errors: Record<string, string> = {
    "invalid-name": "Workspace name must contain 2–100 characters.",
    "invalid-slug": "Please use lowercase letters, numbers and hyphens.",
    "creation-failed": "Workspace creation failed. Check the name and try again.",
  };

  return (
    <main className="tc-login">
      <div className="tc-login-glow tc-login-glow-one" />
      <div className="tc-login-shell" style={{ maxWidth: 560, minHeight: "auto" }}>
        <section className="tc-login-form-panel" style={{ gridColumn: "1 / -1" }}>
          <div className="tc-login-mobile-symbol" style={{ display: "grid" }}>
            B
          </div>

          <div className="tc-login-form-heading">
            <span className="tc-login-form-label">
              BRAND YOU BRAIN / WORKSPACE SETUP
            </span>
            <h2>Build your workspace.</h2>
            <p>
              This is your central operating environment for Tram Systems.
            </p>
          </div>

          {params.error && (
            <div className="tc-login-alert">
              {errors[params.error] ?? "Something went wrong."}
            </div>
          )}

          <form action={createWorkspace} className="tc-login-form">
            <label className="tc-login-field">
              <span>WORKSPACE NAME</span>
              <div className="tc-login-input-wrap">
                <input
                  name="name"
                  defaultValue="Tram Systems"
                  required
                  minLength={2}
                  maxLength={100}
                />
              </div>
            </label>

            <label className="tc-login-field">
              <span>WORKSPACE IDENTIFIER</span>
              <div className="tc-login-input-wrap">
                <input
                  name="slug"
                  defaultValue="tram-systems"
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  required
                />
              </div>
            </label>

            <div style={{ color: "#a99fb5", fontSize: 12 }}>
              Account: {user.email}
              <br />
              Your account will become the workspace owner.
            </div>

            <button type="submit" className="tc-login-submit">
              <span>Create my workspace</span>
              <span>→</span>
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
