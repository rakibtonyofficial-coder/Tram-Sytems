
"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { signIn, signUp } from "./actions";

export default function ControlLoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const searchParams = useSearchParams();

  const error = searchParams.get("error");
  const message = searchParams.get("message");

  const errors: Record<string, string> = {
    "missing-fields": "Please complete all required fields.",
    "invalid-credentials": "Email or password is incorrect.",
    "weak-password": "Your password must be at least 8 characters.",
    "signups-disabled":
      "New account creation is currently turned off. Please contact your administrator.",
    "email-send-failed":
      "We could not send the confirmation email just now. Please wait a few minutes and try again.",
    "invalid-redirect":
      "This sign-up link is not configured correctly. Please contact your administrator.",
    "signup-failed": "Account creation failed. Please try again.",
  };

  return (
    <main className="tc-login">
      <div className="tc-login-glow tc-login-glow-one" />
      <div className="tc-login-glow tc-login-glow-two" />
      <div className="tc-login-grid" />

      <motion.div
        className="tc-login-shell"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <section className="tc-login-brand">
          <div className="tc-login-brand-top">
            <div className="tc-login-symbol">B</div>
            <span>BRAND YOU <b style={{ color: "#D92D20" }}>BRAIN</b></span>
          </div>

          <div className="tc-login-brand-copy">
            <div className="tc-login-eyebrow">
              <span className="tc-login-status-dot" />
              THE BUSINESS OPERATING SYSTEM
            </div>

            <h1>
              One command.
              <br />
              <span>Everything connected.</span>
            </h1>

            <p>
              Your business, projects, clients and intelligence —
              orchestrated from one powerful workspace.
            </p>
          </div>

          <div className="tc-login-brand-footer">
            <div className="tc-login-feature">
              <Sparkles size={16} />
              <span>AI-powered operations</span>
            </div>
            <div className="tc-login-feature">
              <ShieldCheck size={16} />
              <span>Private workspace</span>
            </div>
          </div>
        </section>

        <section className="tc-login-form-panel">
          <div className="tc-login-form-heading">
            <div className="tc-login-mobile-symbol">B</div>
            <span className="tc-login-form-label">BRAND YOU BRAIN / ACCESS</span>
            <h2>{mode === "login" ? "Welcome back." : "Create your account."}</h2>
            <p>
              {mode === "login"
                ? "Sign in to continue to your workspace."
                : "Create your initial Brand You Brain account."}
            </p>
          </div>

          {error && (
            <div className="tc-login-alert">
              {errors[error] ?? "Something went wrong. Please try again."}
            </div>
          )}

          {message === "check-email" && (
            <div className="tc-login-success">
              Check your email to confirm your account.
            </div>
          )}

          <form
            action={mode === "login" ? signIn : signUp}
            className="tc-login-form"
          >
            {mode === "signup" && (
              <label className="tc-login-field">
                <span>FULL NAME</span>
                <input
                  name="fullName"
                  type="text"
                  placeholder="Your name"
                  autoComplete="name"
                  required
                />
              </label>
            )}

            <label className="tc-login-field">
              <span>EMAIL ADDRESS</span>
              <div className="tc-login-input-wrap">
                <Mail size={17} />
                <input
                  name="email"
                  type="email"
                  placeholder="you@company.com"
                  autoComplete="email"
                  required
                />
              </div>
            </label>

            <label className="tc-login-field">
              <span>PASSWORD</span>
              <div className="tc-login-input-wrap">
                <LockKeyhole size={17} />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  minLength={mode === "signup" ? 8 : undefined}
                  required
                />
                <button
                  type="button"
                  className="tc-login-eye"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            <button type="submit" className="tc-login-submit">
              <span>
                {mode === "login" ? "Sign in to Control" : "Create account"}
              </span>
              <ArrowRight size={18} />
            </button>
          </form>

          <div className="tc-login-switch">
            {mode === "login" ? (
              <>
                New to Brand You Brain?{" "}
                <button type="button" onClick={() => setMode("signup")}>
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button type="button" onClick={() => setMode("login")}>
                  Sign in
                </button>
              </>
            )}
          </div>

          <div className="tc-login-security">
            <LockKeyhole size={13} />
            <span>ENCRYPTED AUTHENTICATION · SECURE ACCESS</span>
          </div>
        </section>
      </motion.div>

      <footer className="tc-login-bottom">
        <span>© {new Date().getFullYear()} BRAND YOU BRAIN</span>
        <span>ENGINEERED FOR WHAT&apos;S NEXT.</span>
      </footer>
    </main>
  );
}
