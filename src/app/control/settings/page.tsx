import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceRole } from "@/types/control/workspace";
import { signOutAction } from "../ui/account-actions";
import {
  updatePreferences,
  updateProfileName,
  updateWorkspaceName,
} from "./actions";
import { Settings } from "lucide-react";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  forbidden: "Only workspace owners and admins can rename the workspace.",
  "invalid-name": "Please enter your name.",
  "invalid-workspace-name": "Please enter a workspace name.",
  "profile-update-failed": "Your name could not be saved. Please try again.",
  "workspace-update-failed":
    "The workspace name could not be saved. Please try again.",
  "invalid-preferences":
    "Please choose a currency and timezone from the lists.",
  "preferences-update-failed":
    "Your preferences could not be saved. Please try again.",
};

const SAVED_MESSAGES: Record<string, string> = {
  profile: "Saved — your profile name has been updated.",
  workspace: "Saved — the workspace has been renamed.",
  preferences: "Saved — your preferences have been updated.",
};

const CURRENCY_OPTIONS = ["EUR", "USD", "GBP", "BDT"] as const;
const TIMEZONE_OPTIONS = [
  "Asia/Dhaka",
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Kolkata",
  "America/Los_Angeles",
] as const;

function roleBadgeClass(role: WorkspaceRole): string {
  switch (role) {
    case "owner":
      return ui.badgePurple;
    case "admin":
      return ui.badgeGreen;
    case "manager":
      return ui.badgeAmber;
    default:
      return "";
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const canManageWorkspace =
    context.role === "owner" || context.role === "admin";

  // The user's own profile (display name). The profiles table only
  // exposes id + full_name anywhere in this codebase.
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();

  const fullName = profile?.full_name?.trim() ?? "";

  // The user's stored preferences (profiles.preferences, added by the
  // profile-preferences migration). If that column is not live yet the
  // select errors — in that case the panel stays in its disabled state
  // with the "next migration" notice instead of breaking the page.
  const { data: prefsRow, error: prefsError } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", context.userId)
    .maybeSingle();

  const preferencesAvailable = !prefsError;

  const storedPreferences: Record<string, unknown> =
    prefsRow?.preferences &&
    typeof prefsRow.preferences === "object" &&
    !Array.isArray(prefsRow.preferences)
      ? (prefsRow.preferences as Record<string, unknown>)
      : {};

  const currentCurrency =
    typeof storedPreferences.default_currency === "string" &&
    (CURRENCY_OPTIONS as readonly string[]).includes(
      storedPreferences.default_currency,
    )
      ? storedPreferences.default_currency
      : "EUR";

  const currentTimezone =
    typeof storedPreferences.timezone === "string" &&
    (TIMEZONE_OPTIONS as readonly string[]).includes(
      storedPreferences.timezone,
    )
      ? storedPreferences.timezone
      : "Asia/Dhaka";

  // Member count for the active workspace.
  const { count: memberCount } = await supabase
    .from("workspace_members")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", context.workspace.id);

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Settings size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Settings</h1>
        </div>
      </div>

      <p className={ui.summaryLine}>
        Your profile, this workspace, and how Brand You Brain works for
        you.
      </p>

      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}
      {params.saved && (
        <div className={ui.notice}>
          {SAVED_MESSAGES[params.saved] ?? "Saved."}
        </div>
      )}

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Your profile</h2>
          <p className={ui.panelHint}>
            How you appear to everyone in this workspace.
          </p>

          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Email</span>
            <span className={ui.cellStrong}>{context.email ?? "—"}</span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Role in this workspace</span>
            <span className={`${ui.badge} ${roleBadgeClass(context.role)}`}>
              {context.role}
            </span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Member since</span>
            <span>{formatDate(context.membership.created_at)}</span>
          </div>

          <hr className={ui.divider} />

          <form action={updateProfileName} className={ui.form}>
            <label className={ui.field}>
              <span className={ui.label}>Full name</span>
              <input
                className={ui.input}
                type="text"
                name="full_name"
                required
                defaultValue={fullName}
                placeholder="Your name"
              />
            </label>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Save name
              </button>
            </div>
            <p className={ui.panelHint} style={{ margin: 0 }}>
              The name in the sidebar and top bar picks up the change on your
              next navigation.
            </p>
          </form>
        </section>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Workspace</h2>
          <p className={ui.panelHint}>
            Details of the workspace you are currently working in.
          </p>

          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Workspace name</span>
            <span className={ui.cellStrong}>{context.workspace.name}</span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Slug</span>
            <span className={ui.mono}>{context.workspace.slug}</span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Workspace ID</span>
            <span className={`${ui.mono} ${ui.cellMuted}`}>
              {context.workspace.id}
            </span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Created</span>
            <span>{formatDate(context.workspace.created_at)}</span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Members</span>
            <span>
              {memberCount ?? 0} member{memberCount === 1 ? "" : "s"}
            </span>
          </div>
          <div className={ui.listRow}>
            <span className={ui.cellMuted}>Your role</span>
            <span className={`${ui.badge} ${roleBadgeClass(context.role)}`}>
              {context.role}
            </span>
          </div>

          <hr className={ui.divider} />

          {canManageWorkspace ? (
            <form action={updateWorkspaceName} className={ui.form}>
              <label className={ui.field}>
                <span className={ui.label}>Rename workspace</span>
                <input
                  className={ui.input}
                  type="text"
                  name="workspace_name"
                  required
                  defaultValue={context.workspace.name}
                />
              </label>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Save workspace name
                </button>
              </div>
            </form>
          ) : (
            <p className={ui.panelHint} style={{ margin: 0 }}>
              Only workspace owners and admins can rename the workspace.
            </p>
          )}
      </section>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Preferences</h2>
        <p className={ui.panelHint}>
          Defaults used when Brand You Brain shows money and times.
        </p>
        {preferencesAvailable ? (
          <form action={updatePreferences} className={ui.form}>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Default currency</span>
                <select
                  className={ui.select}
                  name="default_currency"
                  defaultValue={currentCurrency}
                >
                  {CURRENCY_OPTIONS.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Timezone</span>
                <select
                  className={ui.select}
                  name="timezone"
                  defaultValue={currentTimezone}
                >
                  {TIMEZONE_OPTIONS.map((timezone) => (
                    <option key={timezone} value={timezone}>
                      {timezone}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Save preferences
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className={ui.form}>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Default currency</span>
                  <select
                    className={ui.select}
                    name="default_currency"
                    defaultValue="EUR"
                    disabled
                  >
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Timezone</span>
                  <select
                    className={ui.select}
                    name="timezone"
                    defaultValue="Asia/Dhaka"
                    disabled
                  >
                    {TIMEZONE_OPTIONS.map((timezone) => (
                      <option key={timezone} value={timezone}>
                        {timezone}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            <div className={ui.notice} style={{ marginTop: 16 }}>
              Preferences storage arrives with the next migration.
            </div>
          </>
        )}
      </section>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Session</h2>
        <p className={ui.panelHint}>
          Signed in as {context.email ?? "your account"} · Workspace{" "}
          {context.workspace.name}
        </p>
        <form action={signOutAction}>
          <button type="submit" className={ui.btnDanger}>
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}
