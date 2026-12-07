import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { PortalInvitePreview } from "@/lib/portal";
import { acceptPortalInvite } from "../../actions";
import PortalAuthForm from "../../auth-form";
import styles from "../../portal.module.css";

// Public route: the invite state comes from the
// get_portal_invite_preview RPC on every request (no table
// access, and the invited email is never exposed).
export const instant = false;

const ACCEPT_ERRORS: Record<string, string> = {
  email_mismatch:
    "This invite was sent to a different email address. Sign in with the account that received the invite, or ask your team to send a new invite to your address.",
  revoked: "This invite has been revoked. Ask your team to send a new one.",
  not_found: "This invite link is not valid. It may have already been used.",
  not_signed_in: "Please sign in first, then accept your invite.",
};

function MessageCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.authWrap}>
      <div className={styles.authCard}>
        <p className={styles.authKicker}>Client Portal</p>
        <h1 className={styles.authTitle}>{title}</h1>
        <div className={styles.authText}>{children}</div>
      </div>
    </div>
  );
}

export default async function PortalJoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { token } = await params;
  const { error: rawError, message } = await searchParams;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_portal_invite_preview", {
    p_token: token,
  });
  const preview = (data ?? null) as PortalInvitePreview | null;

  if (!preview) {
    return (
      <MessageCard title="This invite link is not valid">
        The link may be wrong or the invite may no longer exist. If your team
        sent you this link, please ask them for a fresh one.
      </MessageCard>
    );
  }

  if (preview.status === "revoked") {
    return (
      <MessageCard title="This invite has been revoked">
        Your team has withdrawn this invite. If you still need portal access,
        please ask them to send a new one.
      </MessageCard>
    );
  }

  if (preview.status === "active") {
    return (
      <MessageCard title="This invite has already been used">
        This link has already been accepted. If that was you, sign in to open
        your portal.
        <br />
        <br />
        <Link className={styles.btnPrimary} href="/portal/login">
          Sign in
        </Link>
      </MessageCard>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const workspaceName = preview.workspace_name ?? "your team";
  const clientName = preview.company_name ?? preview.contact_name;
  const joinPath = `/portal/join/${token}`;

  // The ?error= param is shared by two flows on this page: the
  // accept-invite action (codes in ACCEPT_ERRORS above) and the
  // auth form below it (sign-in / sign-up failures, whose codes
  // live in PORTAL_AUTH_ERRORS). Route each code to the context
  // that owns it — an auth failure must not be worded as an
  // invite problem, and vice versa. Signed-in visitors only see
  // the accept form, so for them every code is accept context.
  const authError =
    !user && rawError && !(rawError in ACCEPT_ERRORS) ? rawError : undefined;
  const acceptError = rawError && !authError ? rawError : undefined;

  return (
    <div className={styles.authWrap}>
      <div className={styles.authCard}>
        <p className={styles.authKicker}>Client Portal · Invite</p>
        <h1 className={styles.authTitle}>
          You&apos;re invited to the {workspaceName} client portal
        </h1>
        <p className={styles.authText}>
          {clientName
            ? `This portal is for ${clientName}. `
            : ""}
          In your portal you can follow your projects, see your invoices and
          send requests straight to the {workspaceName} team.
        </p>

        {acceptError && (
          <div className={styles.error} style={{ marginBottom: 16 }}>
            {ACCEPT_ERRORS[acceptError] ??
              "Something went wrong accepting this invite. Please try again."}
          </div>
        )}

        {user ? (
          <form action={acceptPortalInvite} className={styles.form}>
            <input type="hidden" name="token" value={token} />
            <p className={styles.authText} style={{ margin: 0 }}>
              You are signed in as {user.email}. Accept the invite to link
              this account to the portal — use the account that received the
              invite, or acceptance will be refused.
            </p>
            <button type="submit" className={styles.btnPrimary}>
              Accept invite
            </button>
          </form>
        ) : (
          <>
            <p className={styles.authText}>
              Sign in with the email address this invite was sent to — or
              create your account with that email — then accept the invite.
            </p>
            <PortalAuthForm
              next={joinPath}
              back={joinPath}
              allowSignUp
              error={authError}
              message={message}
            />
          </>
        )}
      </div>
    </div>
  );
}
