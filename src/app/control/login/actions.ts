"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { logSignUpError, signUpErrorCode } from "@/lib/supabase/auth-errors";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/control/login?error=missing-fields");
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect("/control/login?error=invalid-credentials");
  }

  redirect("/control/dashboard");
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (!email || !password || !fullName) {
    redirect("/control/login?error=missing-fields");
  }

  if (password.length < 8) {
    redirect("/control/login?error=weak-password");
  }

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin") ?? "http://localhost:3000";

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
      emailRedirectTo: `${origin}/auth/callback?next=/control/dashboard`,
    },
  });

  if (error) {
    logSignUpError("control signUp", error);
    redirect(`/control/login?error=${signUpErrorCode(error)}`);
  }

  if (data.session) {
    redirect("/control/dashboard");
  }

  redirect("/control/login?message=check-email");
}
