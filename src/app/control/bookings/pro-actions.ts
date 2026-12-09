"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";

/**
 * Bookings Pro management actions: booking types and member
 * availability. These only ever run from the Types and
 * Availability pages, which render their not-live notice until
 * the 20261210100000 migration has run — a failed write here
 * therefore lands back on the page with a plain error.
 */

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function minutes(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function revalidateBookings() {
  revalidatePath("/control/bookings");
  revalidatePath("/control/bookings/list");
  revalidatePath("/control/bookings/requests");
  revalidatePath("/control/bookings/types");
  revalidatePath("/control/bookings/availability");
}

/* ---------------- Booking types ---------------- */

export async function createBookingType(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const back = "/control/bookings/types";

  const name = text(formData, "name");
  if (!name) {
    redirect(`${back}?error=missing-fields`);
  }

  const { error } = await supabase.from("booking_types").insert({
    workspace_id: context.workspace.id,
    name,
    duration_minutes: minutes(text(formData, "duration_minutes"), 60, 5, 1440),
    buffer_minutes: minutes(text(formData, "buffer_minutes"), 0, 0, 1440),
  });

  if (error) {
    redirect(`${back}?error=save-failed`);
  }
  revalidateBookings();
  redirect(back);
}

export async function updateBookingType(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const back = "/control/bookings/types";

  const id = text(formData, "id");
  const name = text(formData, "name");
  if (!id || !name) {
    redirect(`${back}?error=missing-fields`);
  }

  const { error } = await supabase
    .from("booking_types")
    .update({
      name,
      duration_minutes: minutes(
        text(formData, "duration_minutes"),
        60,
        5,
        1440,
      ),
      buffer_minutes: minutes(text(formData, "buffer_minutes"), 0, 0, 1440),
    })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${back}?error=save-failed`);
  }
  revalidateBookings();
  redirect(back);
}

export async function setBookingTypeActive(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const back = "/control/bookings/types";

  const id = text(formData, "id");
  if (!id) {
    redirect(back);
  }
  const isActive = text(formData, "is_active") === "true";

  const { error } = await supabase
    .from("booking_types")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${back}?error=save-failed`);
  }
  revalidateBookings();
  redirect(back);
}

/* ---------------- Availability ---------------- */

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

function validTime(raw: string | null): string | null {
  if (!raw || !/^\d{2}:\d{2}/.test(raw)) return null;
  return raw.slice(0, 5);
}

export async function saveAvailability(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const memberId = text(formData, "member_id");
  if (!memberId) {
    redirect("/control/bookings/availability");
  }
  const back = `/control/bookings/availability?member=${memberId}`;
  const workspaceId = context.workspace.id;

  // The member must belong to this workspace — never write
  // availability for an arbitrary user id from the form.
  const { data: membership } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", memberId)
    .maybeSingle();
  if (!membership) {
    redirect("/control/bookings/availability?error=save-failed");
  }

  for (const weekday of WEEKDAYS) {
    const off = formData.get(`off_${weekday}`) === "on";
    const start = validTime(text(formData, `start_${weekday}`));
    const end = validTime(text(formData, `end_${weekday}`));
    if (off || !start || !end || end <= start) {
      // No row for a weekday = that day is not a working day.
      const { error } = await supabase
        .from("booking_availability")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("user_id", memberId)
        .eq("weekday", weekday);
      if (error) {
        redirect(`${back}&error=save-failed`);
      }
      continue;
    }
    const { error } = await supabase.from("booking_availability").upsert(
      {
        workspace_id: workspaceId,
        user_id: memberId,
        weekday,
        start_time: start,
        end_time: end,
      },
      { onConflict: "workspace_id,user_id,weekday" },
    );
    if (error) {
      redirect(`${back}&error=save-failed`);
    }
  }

  revalidateBookings();
  redirect(back);
}

export async function addDayOff(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const memberId = text(formData, "member_id");
  const date = text(formData, "date");
  if (!memberId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    redirect("/control/bookings/availability?error=missing-fields");
  }
  const back = `/control/bookings/availability?member=${memberId}`;

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", context.workspace.id)
    .eq("user_id", memberId)
    .maybeSingle();
  if (!membership) {
    redirect("/control/bookings/availability?error=save-failed");
  }

  const { error } = await supabase.from("booking_days_off").insert({
    workspace_id: context.workspace.id,
    user_id: memberId,
    date,
    note: text(formData, "note"),
  });

  if (error) {
    // Most likely the unique (workspace, member, date) pair —
    // the day is already marked off.
    redirect(`${back}&error=save-failed`);
  }
  revalidateBookings();
  redirect(back);
}

export async function deleteDayOff(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  const memberId = text(formData, "member_id");
  const back = memberId
    ? `/control/bookings/availability?member=${memberId}`
    : "/control/bookings/availability";
  if (!id) {
    redirect(back);
  }

  const { error } = await supabase
    .from("booking_days_off")
    .delete()
    .eq("id", id)
    .eq("workspace_id", context.workspace.id);

  if (error) {
    redirect(`${back}&error=save-failed`);
  }
  revalidateBookings();
  redirect(back);
}
