"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { BOOKING_STATUSES } from "@/types/control/bookings";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// Only ever redirect inside the Bookings section.
function safeNext(formData: FormData, fallback: string): string {
  const next = text(formData, "next");
  if (next && next.startsWith("/control/bookings")) return next;
  return fallback;
}

function parseDuration(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return 60;
  return Math.min(1440, Math.max(5, parsed));
}

// Combine the form's separate date + time inputs into one
// moment. Both are required for a scheduled booking; a missing
// pair means "not scheduled yet" (used by the edit form, where
// clearing them unschedules the booking).
function parseStartsAt(
  date: string | null,
  time: string | null,
): { startsAt: string | null; invalid: boolean } {
  if (!date && !time) return { startsAt: null, invalid: false };
  if (!date || !time) return { startsAt: null, invalid: true };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) {
    return { startsAt: null, invalid: true };
  }
  const parsed = new Date(`${date}T${time}`);
  if (Number.isNaN(parsed.getTime())) return { startsAt: null, invalid: true };
  return { startsAt: parsed.toISOString(), invalid: false };
}

export async function createBooking(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const back = safeNext(formData, "/control/bookings");

  const title = text(formData, "title");
  const { startsAt, invalid } = parseStartsAt(
    text(formData, "date"),
    text(formData, "time"),
  );
  if (!title || invalid || !startsAt) {
    redirect(`${back}?error=missing-fields`);
  }

  const duration = parseDuration(text(formData, "duration_minutes"));
  const endsAt = new Date(
    new Date(startsAt).getTime() + duration * 60 * 1000,
  ).toISOString();

  const rawStatus = text(formData, "status");
  const status =
    rawStatus === "requested" || rawStatus === "confirmed"
      ? rawStatus
      : "confirmed";

  const { error } = await supabase.from("bookings").insert({
    workspace_id: context.workspace.id,
    contact_id: text(formData, "contact_id"),
    title,
    service: text(formData, "service"),
    starts_at: startsAt,
    ends_at: endsAt,
    status,
    notes: text(formData, "notes"),
    source: "manual",
    created_by: context.userId,
  });

  if (error) {
    redirect(`${back}?error=create-failed`);
  }

  revalidatePath("/control/bookings");
  revalidatePath("/control/bookings/list");
  revalidatePath("/control/bookings/requests");
  redirect(back);
}

export async function updateBooking(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/bookings/list");
  }
  const back = `/control/bookings/${id}`;

  const title = text(formData, "title");
  const { startsAt, invalid } = parseStartsAt(
    text(formData, "date"),
    text(formData, "time"),
  );
  if (!title || invalid) {
    redirect(`${back}?error=missing-fields`);
  }

  const duration = parseDuration(text(formData, "duration_minutes"));
  const endsAt = startsAt
    ? new Date(
        new Date(startsAt).getTime() + duration * 60 * 1000,
      ).toISOString()
    : null;

  const { error } = await supabase
    .from("bookings")
    .update({
      contact_id: text(formData, "contact_id"),
      title,
      service: text(formData, "service"),
      starts_at: startsAt,
      ends_at: endsAt,
      notes: text(formData, "notes"),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${back}?error=update-failed`);
  }

  revalidatePath("/control/bookings");
  revalidatePath("/control/bookings/list");
  revalidatePath("/control/bookings/requests");
  revalidatePath(back);
  redirect(back);
}

export async function setBookingStatus(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/bookings/list");
  }
  const back = safeNext(formData, `/control/bookings/${id}`);

  const status = text(formData, "status");
  if (!status || !(BOOKING_STATUSES as readonly string[]).includes(status)) {
    redirect(`${back}?error=update-failed`);
  }

  const { error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${back}?error=update-failed`);
  }

  revalidatePath("/control/bookings");
  revalidatePath("/control/bookings/list");
  revalidatePath("/control/bookings/requests");
  redirect(back);
}

export async function deleteBooking(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/bookings/list");
  }

  const { error } = await supabase
    .from("bookings")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`/control/bookings/${id}?error=delete-failed`);
  }

  revalidatePath("/control/bookings");
  revalidatePath("/control/bookings/list");
  revalidatePath("/control/bookings/requests");
  redirect("/control/bookings/list");
}
