"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/control/workspace";
import {
  describeConflict,
  findConflictsForSlot,
  loadBookingsPro,
  type BookingsProData,
} from "@/lib/control/bookings-pro";
import { createClient } from "@/lib/supabase/server";
import { BOOKING_STATUSES, type Booking } from "@/types/control/bookings";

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

// Bookings Pro fields from a form, resolved against the loaded
// pro data. Returns null when the Pro migration has not run —
// callers then write exactly the v1 payload. When a type is
// picked, the booking's free-text service is the type's name
// (the two stay synced, as website bookings expect).
function proFields(
  formData: FormData,
  pro: BookingsProData,
): {
  booking_type_id: string | null;
  assigned_to: string | null;
  service: string | null;
} | null {
  if (!pro.available) return null;
  const typeId = text(formData, "booking_type_id");
  const type = typeId ? (pro.typesById.get(typeId) ?? null) : null;
  return {
    booking_type_id: type ? type.id : null,
    assigned_to: text(formData, "assigned_to"),
    service: type ? type.name : text(formData, "service"),
  };
}

function conflictRedirect(back: string, conflictTitle: string): never {
  redirect(
    `${back}?error=conflict&conflict=${encodeURIComponent(conflictTitle)}`,
  );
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

  const pro = await loadBookingsPro(supabase, context.workspace.id);
  const fields = proFields(formData, pro);

  // Double-booking guard (Bookings Pro): a hard conflict blocks
  // the save and names the booking it clashes with.
  if (fields) {
    const conflicts = await findConflictsForSlot(
      supabase,
      context.workspace.id,
      pro,
      {
        startsAt,
        endsAt,
        assignedTo: fields.assigned_to,
        typeId: fields.booking_type_id,
      },
    );
    if (conflicts.length > 0) {
      conflictRedirect(back, describeConflict(conflicts[0]));
    }
  }

  const { error } = await supabase.from("bookings").insert({
    workspace_id: context.workspace.id,
    contact_id: text(formData, "contact_id"),
    title,
    service: fields ? fields.service : text(formData, "service"),
    starts_at: startsAt,
    ends_at: endsAt,
    status,
    notes: text(formData, "notes"),
    source: "manual",
    created_by: context.userId,
    ...(fields
      ? {
          booking_type_id: fields.booking_type_id,
          assigned_to: fields.assigned_to,
        }
      : {}),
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

  const pro = await loadBookingsPro(supabase, context.workspace.id);
  const fields = proFields(formData, pro);

  if (fields && startsAt && endsAt) {
    const conflicts = await findConflictsForSlot(
      supabase,
      context.workspace.id,
      pro,
      {
        id,
        startsAt,
        endsAt,
        assignedTo: fields.assigned_to,
        typeId: fields.booking_type_id,
      },
    );
    if (conflicts.length > 0) {
      conflictRedirect(back, describeConflict(conflicts[0]));
    }
  }

  const { error } = await supabase
    .from("bookings")
    .update({
      contact_id: text(formData, "contact_id"),
      title,
      service: fields ? fields.service : text(formData, "service"),
      starts_at: startsAt,
      ends_at: endsAt,
      notes: text(formData, "notes"),
      ...(fields
        ? {
            booking_type_id: fields.booking_type_id,
            assigned_to: fields.assigned_to,
          }
        : {}),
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

  // Confirming a request that already carries a time runs the
  // same double-booking guard as creating one (Bookings Pro).
  // Unscheduled requests confirm exactly as before.
  if (status === "confirmed") {
    const pro = await loadBookingsPro(supabase, context.workspace.id);
    if (pro.available) {
      const { data: row } = await supabase
        .from("bookings")
        .select("*")
        .eq("id", id)
        .eq("workspace_id", context.workspace.id)
        .maybeSingle();
      const booking = row as Booking | null;
      if (booking?.starts_at && booking.ends_at) {
        const conflicts = await findConflictsForSlot(
          supabase,
          context.workspace.id,
          pro,
          {
            id,
            startsAt: booking.starts_at,
            endsAt: booking.ends_at,
            assignedTo: booking.assigned_to ?? null,
            typeId: booking.booking_type_id ?? null,
          },
        );
        if (conflicts.length > 0) {
          conflictRedirect(back, describeConflict(conflicts[0]));
        }
      }
    }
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

/**
 * Move a booking to a new moment (Bookings Pro): date, time and
 * length only — title, contact and everything else stay with
 * the Details form. Runs the double-booking guard before saving
 * once the Pro migration is in; before that it simply moves the
 * booking, as an edit through the old form would have.
 */
export async function rescheduleBooking(formData: FormData) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();

  const id = text(formData, "id");
  if (!id) {
    redirect("/control/bookings/list");
  }
  const back = `/control/bookings/${id}`;

  const { startsAt, invalid } = parseStartsAt(
    text(formData, "date"),
    text(formData, "time"),
  );
  if (invalid || !startsAt) {
    redirect(`${back}?error=missing-fields`);
  }

  const duration = parseDuration(text(formData, "duration_minutes"));
  const endsAt = new Date(
    new Date(startsAt).getTime() + duration * 60 * 1000,
  ).toISOString();

  const pro = await loadBookingsPro(supabase, context.workspace.id);
  if (pro.available) {
    const { data: row } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", id)
      .eq("workspace_id", context.workspace.id)
      .maybeSingle();
    const booking = row as Booking | null;
    if (!booking) {
      redirect("/control/bookings/list");
    }
    const conflicts = await findConflictsForSlot(
      supabase,
      context.workspace.id,
      pro,
      {
        id,
        startsAt,
        endsAt,
        assignedTo: booking.assigned_to ?? null,
        typeId: booking.booking_type_id ?? null,
      },
    );
    if (conflicts.length > 0) {
      conflictRedirect(back, describeConflict(conflicts[0]));
    }
  }

  const { error } = await supabase
    .from("bookings")
    .update({ starts_at: startsAt, ends_at: endsAt })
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
