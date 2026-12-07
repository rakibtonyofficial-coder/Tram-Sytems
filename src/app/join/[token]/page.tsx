import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import { createClient } from "@/lib/supabase/server";
import { acceptInvite } from "./actions";
import styles from "./join.module.css";

// Public route: the invite state comes from the
// get_invite_preview RPC on every request (no table access).
export const instant = false;

type InvitePreview = {
  workspace_name: string | null;
  role: string;
  status: string;
  expired: boolean;
};

const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz"],
});

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const shellClass = `${styles.shell} ${fraunces.variable} ${inter.variable}`;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACCEPT_ERRORS: Record<string, string> = {
  email_mismatch:
    "This invite was sent to a different email address. Sign in with the account that received the invite, or ask the workspace admin to send a new invite to your address.",
  expired: "This invite has expired. Ask the workspace admin to send a new one.",
  revoked: "This invite has been revoked. Ask the workspace admin to send a new one.",
  not_found: "This invite link is not valid. It may have already been used.",
};

function MessageCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className={shellClass}>
      <div className={styles.card}>
        <p className={styles.kicker}>Brand You Brain</p>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.description}>{children}</div>
      </div>
    </main>
  );
}

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error: acceptError } = await searchParams;
  const supabase = await createClient();

  let preview: InvitePreview | null = null;
  if (UUID_PATTERN.test(token)) {
    const { data } = await supabase.rpc("get_invite_preview", {
      p_token: token,
    });
    preview = (data ?? null) as InvitePreview | null;
  }

  if (!preview) {
    return (
      <MessageCard title="This invite link is not valid">
        The link may be wrong or the invite may no longer exist. If you were
        sent this link by a workspace admin, please ask them for a fresh one.
      </MessageCard>
    );
  }

  if (preview.status === "revoked") {
    return (
      <MessageCard title="This invite has been revoked">
        The workspace admin has withdrawn this invite. If you still need
        access, please ask them to send a new one.
      </MessageCard>
    );
  }

  if (preview.status === "accepted") {
    return (
      <MessageCard title="This invite has already been used">
        This link has already been accepted. If that was you, sign in to open
        your workspace.
        <br />
        <Link className={styles.button} href="/control/login">
          Sign in
        </Link>
      </MessageCard>
    );
  }

  if (preview.expired) {
    return (
      <MessageCard title="This invite has expired">
        Invite links work for 7 days. Ask the workspace admin to send you a
        new one.
      </MessageCard>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const workspaceName = preview.workspace_name ?? "a workspace";

  return (
    <main className={shellClass}>
      <div className={styles.card}>
        <p className={styles.kicker}>Brand You Brain · Workspace invite</p>
        <h1 className={styles.title}>
          You&apos;re invited to join {workspaceName}
        </h1>
        <p className={styles.description}>
          Accepting this invite adds you to the {workspaceName} workspace on
          Brand You Brain with the role below.
        </p>
        <div className={styles.meta}>
          <span className={styles.badge}>{preview.role}</span>
        </div>

        {acceptError === "already_member" ? (
          <div className={styles.error}>
            You&apos;re already a member of this workspace.
            <br />
            <Link href="/control/dashboard">Open your dashboard →</Link>
          </div>
        ) : acceptError ? (
          <div className={styles.error}>
            {ACCEPT_ERRORS[acceptError] ??
              "Something went wrong accepting this invite. Please try again."}
          </div>
        ) : null}

        {user ? (
          <form action={acceptInvite} className={styles.form}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={styles.button}>
              Accept invite
            </button>
          </form>
        ) : (
          <>
            <p className={styles.description}>
              Sign in with the email address this invite was sent to, then
              come back to this link to accept it. New to Brand You Brain? You
              can create your account on the sign-in page first.
            </p>
            <Link className={styles.button} href="/control/login">
              Sign in to accept
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
