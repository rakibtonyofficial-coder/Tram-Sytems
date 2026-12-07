import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PortalAuthForm from "../auth-form";
import styles from "../portal.module.css";

// Reads the current session on every request.
export const instant = false;

export default async function PortalLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/portal");
  }

  return (
    <div className={styles.authWrap}>
      <div className={styles.authCard}>
        <p className={styles.authKicker}>Client Portal</p>
        <h1 className={styles.authTitle}>Welcome back</h1>
        <p className={styles.authText}>
          Sign in to see your projects, invoices and requests. Use the email
          address your invite was sent to.
        </p>
        <PortalAuthForm
          next="/portal"
          back="/portal/login"
          error={error}
          message={message}
        />
        <p className={styles.authText} style={{ margin: "18px 0 0" }}>
          Have an invite link from your team? Open it to create your account
          and activate your portal.
        </p>
      </div>
    </div>
  );
}
