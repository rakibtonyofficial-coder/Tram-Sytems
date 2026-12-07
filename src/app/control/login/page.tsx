import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ControlLoginForm from "./login-form";

// Reads the current session on every request, so it cannot be
// prerendered. Opt out of instant prerendering (Cache Components).
export const instant = false;

export default async function ControlLoginPage() {
  // Already signed in? The login form is a dead end — go straight to
  // the dashboard. (Workspace membership is resolved there; a user
  // without a workspace is forwarded to onboarding by the context.)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/control/dashboard");
  }

  return (
    <Suspense
      fallback={
        <main className="tc-login">
          <div className="tc-login-glow tc-login-glow-one" />
          <div className="tc-login-glow tc-login-glow-two" />
          <div className="tc-login-grid" />
        </main>
      }
    >
      <ControlLoginForm />
    </Suspense>
  );
}
