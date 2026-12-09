import { describe, expect, it } from "vitest";
import {
  availabilityWarnings,
  findBookingConflicts,
  occupiedRangeMs,
  type ConflictBooking,
} from "@/lib/control/booking-conflicts";

// Local-time helpers: the conflict logic compares instants, and
// the availability logic reads local wall-clock components, so
// tests build dates from local parts to stay timezone-proof.
function localIso(
  year: number,
  month: number, // 1-based
  day: number,
  hour: number,
  minute = 0,
): string {
  return new Date(year, month - 1, day, hour, minute).toISOString();
}

function booking(
  overrides: Partial<ConflictBooking> & { id: string },
): ConflictBooking {
  return {
    title: `Booking ${overrides.id}`,
    // 10:00–11:00 local on Mon 5 Jan 2026.
    startsAt: localIso(2026, 1, 5, 10),
    endsAt: localIso(2026, 1, 5, 11),
    status: "confirmed",
    assignedTo: "member-a",
    bufferMinutes: 0,
    ...overrides,
  };
}

describe("occupiedRangeMs", () => {
  it("widens the range by the buffer on both sides", () => {
    const range = occupiedRangeMs(
      localIso(2026, 1, 5, 10),
      localIso(2026, 1, 5, 11),
      15,
    );
    expect(range.start).toBe(new Date(2026, 0, 5, 9, 45).getTime());
    expect(range.end).toBe(new Date(2026, 0, 5, 11, 15).getTime());
  });

  it("with a zero buffer the range is the booking itself", () => {
    const range = occupiedRangeMs(
      localIso(2026, 1, 5, 10),
      localIso(2026, 1, 5, 11),
      0,
    );
    expect(range.start).toBe(new Date(2026, 0, 5, 10).getTime());
    expect(range.end).toBe(new Date(2026, 0, 5, 11).getTime());
  });
});

describe("findBookingConflicts", () => {
  const candidate = {
    startsAt: localIso(2026, 1, 5, 10, 30),
    endsAt: localIso(2026, 1, 5, 11, 30),
    assignedTo: "member-a",
    bufferMinutes: 0,
  };

  it("flags a straightforward overlap for the same assignee", () => {
    const conflicts = findBookingConflicts(candidate, [booking({ id: "b1" })]);
    expect(conflicts.map((b) => b.id)).toEqual(["b1"]);
  });

  it("ignores bookings for a different assignee", () => {
    const conflicts = findBookingConflicts(candidate, [
      booking({ id: "b1", assignedTo: "member-b" }),
    ]);
    expect(conflicts).toEqual([]);
  });

  it("treats unassigned bookings as one shared pool", () => {
    const unassigned = { ...candidate, assignedTo: null };
    expect(
      findBookingConflicts(unassigned, [
        booking({ id: "b1", assignedTo: null }),
      ]).map((b) => b.id),
    ).toEqual(["b1"]);
    // …but an unassigned candidate never clashes with an assigned one.
    expect(
      findBookingConflicts(unassigned, [booking({ id: "b2" })]),
    ).toEqual([]);
    // …and an assigned candidate never clashes with the unassigned pool.
    expect(
      findBookingConflicts(candidate, [
        booking({ id: "b3", assignedTo: null }),
      ]),
    ).toEqual([]);
  });

  it("cancelled bookings free their slot", () => {
    const conflicts = findBookingConflicts(candidate, [
      booking({ id: "b1", status: "cancelled" }),
    ]);
    expect(conflicts).toEqual([]);
  });

  it("requested, done and no_show bookings still occupy their slot", () => {
    for (const status of ["requested", "done", "no_show"]) {
      const conflicts = findBookingConflicts(candidate, [
        booking({ id: "b1", status }),
      ]);
      expect(conflicts.map((b) => b.id)).toEqual(["b1"]);
    }
  });

  it("back-to-back bookings that only touch do not conflict", () => {
    const after = {
      startsAt: localIso(2026, 1, 5, 11),
      endsAt: localIso(2026, 1, 5, 12),
      assignedTo: "member-a",
      bufferMinutes: 0,
    };
    expect(findBookingConflicts(after, [booking({ id: "b1" })])).toEqual([]);
    const before = {
      startsAt: localIso(2026, 1, 5, 9),
      endsAt: localIso(2026, 1, 5, 10),
      assignedTo: "member-a",
      bufferMinutes: 0,
    };
    expect(findBookingConflicts(before, [booking({ id: "b1" })])).toEqual([]);
  });

  it("a buffer turns a touching neighbour into a conflict", () => {
    const after = {
      startsAt: localIso(2026, 1, 5, 11),
      endsAt: localIso(2026, 1, 5, 12),
      assignedTo: "member-a",
      bufferMinutes: 0,
    };
    // Existing booking carries a 15-minute buffer → it occupies
    // until 11:15, so an 11:00 start clashes.
    expect(
      findBookingConflicts(after, [
        booking({ id: "b1", bufferMinutes: 15 }),
      ]).map((b) => b.id),
    ).toEqual(["b1"]);
    // The candidate's own buffer reaches backwards the same way.
    expect(
      findBookingConflicts({ ...after, bufferMinutes: 15 }, [
        booking({ id: "b1" }),
      ]).map((b) => b.id),
    ).toEqual(["b1"]);
  });

  it("a booking never conflicts with itself when editing", () => {
    const conflicts = findBookingConflicts({ ...candidate, id: "b1" }, [
      booking({ id: "b1" }),
    ]);
    expect(conflicts).toEqual([]);
  });

  it("a slot on another day does not conflict", () => {
    const conflicts = findBookingConflicts(candidate, [
      booking({
        id: "b1",
        startsAt: localIso(2026, 1, 6, 10),
        endsAt: localIso(2026, 1, 6, 11),
      }),
    ]);
    expect(conflicts).toEqual([]);
  });
});

describe("availabilityWarnings", () => {
  // Mon 5 Jan 2026 is a Monday (weekday 1).
  const mondayHours = [{ weekday: 1, startTime: "09:00", endTime: "17:00" }];

  it("no hours set at all means always available — no warnings", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 20),
      endsAt: localIso(2026, 1, 5, 21),
      availability: [],
      daysOff: [],
    });
    expect(warnings).toEqual([]);
  });

  it("inside the day's hours there is no warning", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 10),
      endsAt: localIso(2026, 1, 5, 11),
      availability: mondayHours,
      daysOff: [],
    });
    expect(warnings).toEqual([]);
  });

  it("starting before the day's hours warns", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 8),
      endsAt: localIso(2026, 1, 5, 9, 30),
      availability: mondayHours,
      daysOff: [],
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Outside working hours");
  });

  it("ending after the day's hours warns", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 16, 30),
      endsAt: localIso(2026, 1, 5, 17, 30),
      availability: mondayHours,
      daysOff: [],
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("09:00–17:00");
  });

  it("a weekday with no hours set warns when other days have hours", () => {
    // Tuesday 6 Jan 2026 has no row.
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 6, 10),
      endsAt: localIso(2026, 1, 6, 11),
      availability: mondayHours,
      daysOff: [],
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("no hours are set for Tuesdays");
  });

  it("a day off warns even with no weekly hours set", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 10),
      endsAt: localIso(2026, 1, 5, 11),
      availability: [],
      daysOff: ["2026-01-05"],
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("day off");
  });

  it("a day off on another date does not warn", () => {
    const warnings = availabilityWarnings({
      startsAt: localIso(2026, 1, 5, 10),
      endsAt: localIso(2026, 1, 5, 11),
      availability: mondayHours,
      daysOff: ["2026-01-12"],
    });
    expect(warnings).toEqual([]);
  });
});
