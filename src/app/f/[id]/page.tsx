import { Fraunces, Inter } from "next/font/google";
import { createClient } from "@/lib/supabase/server";
import type { PublicForm } from "@/types/control/forms";
import PublicFormFields from "./public-form";
import styles from "./form.module.css";

// Public route: the form definition comes from the
// get_public_form RPC on every request (no table access).
export const instant = false;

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

export default async function PublicFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ embed?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  // Embed mode (?embed=1): the form is iframed into another
  // website, so it renders with no page chrome at all — no card,
  // no heading block, transparent background, tight padding.
  const embed = query.embed === "1";
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_public_form", { p_form_id: id });
  const form = (data ?? null) as PublicForm | null;

  if (!form) {
    if (embed) {
      return (
        <main className={`${styles.shellEmbed} ${fraunces.variable} ${inter.variable}`}>
          <p className={styles.description}>This form is not available.</p>
        </main>
      );
    }
    return (
      <main className={shellClass}>
        <div className={styles.card}>
          <p className={styles.kicker}>Tram Systems</p>
          <h1 className={styles.title}>This form is not available</h1>
          <p className={styles.description}>
            The link may be wrong, or the form has been switched off. If you
            were sent this link by a business, please contact them directly.
          </p>
        </div>
      </main>
    );
  }

  if (embed) {
    return (
      <main className={`${styles.shellEmbed} ${fraunces.variable} ${inter.variable}`}>
        <PublicFormFields form={form} />
      </main>
    );
  }

  return (
    <main className={shellClass}>
      <div className={styles.card}>
        <p className={styles.kicker}>Tram Systems</p>
        <h1 className={styles.title}>{form.name}</h1>
        {form.description ? (
          <p className={styles.description}>{form.description}</p>
        ) : null}
        <PublicFormFields form={form} />
      </div>
    </main>
  );
}
