
import { Suspense } from "react";
import ControlLoginForm from "./login-form";

export default function ControlLoginPage() {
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
