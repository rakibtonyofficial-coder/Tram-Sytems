import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { loadBookingsPro } from "@/lib/control/bookings-pro";
import { loadWorkspaceMembers } from "@/lib/control/task-data";
import { createClient } from "@/lib/supabase/server";
import { CalendarClock } from "lucide-react";
import { addDayOff, deleteDayOff, saveAvailability } from "../pro-actions";
import BookingsProNotReadyNotice from "../pro-not-ready";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

// Display order is Monday-first; the stored weekday numbers
// follow the JS Date.getDay() convention (0 = Sunday).
const WEEKDAY_ORDER: Array<{ weekday: number; label: string }> = [
  { weekday: 1, label: "Monday" },
  { weekday: 2, label: "Tuesday" },
  { weekday: 3, label: "Wednesday" },
  { weekday: 4, label: "Thursday" },
  { weekday: 5, label: "Friday" },
  { weekday: 6, label: "Saturday" },
  { weekday: 0, label: "Sunday" },
];

function formatDayOffDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Availability (Bookings Pro): weekly working hours and days
 * off per member. Hours never block a booking — they drive the
 * warning badges on bookings that land outside them. A member
 * with no hours set is treated as always available.
 */
export default async function BookingAvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string; error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  const pro = await loadBookingsPro(supabase, workspaceId);

  return (
    <main className={ui.page}>
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <CalendarClock size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Availability</h1>
        </div>
      </header>

      {!pro.available ? (
        <BookingsProNotReadyNotice />
      ) : (
        <AvailabilityEditor
          params={params}
          workspaceId={workspaceId}
          currentUserId={context.userId}
          pro={pro}
        />
      )}
    </main>
  );
}

async function AvailabilityEditor({
  params,
  workspaceId,
  currentUserId,
  pro,
}: {
  params: { member?: string; error?: string };
  workspaceId: string;
  currentUserId: string;
  pro: Awaited<ReturnType<typeof loadBookingsPro>>;
}) {
  const supabase = await createClient();
  const { members } = await loadWorkspaceMembers(supabase, workspaceId);

  const selected =
    members.find((m) => m.id === params.member) ??
    members.find((m) => m.id === currentUserId) ??
    members[0] ??
    null;

  if (!selected) {
    return (
      <div className={ui.emptyPlain}>
        <p className={ui.emptyPlainTitle}>No team members yet.</p>
        <p className={ui.emptyPlainText}>
          Availability is set per team member — invite your team first, then
          come back to set their working hours.
        </p>
      </div>
    );
  }

  const hoursByWeekday = new Map(
    pro.availability
      .filter((row) => row.user_id === selected.id)
      .map((row) => [row.weekday, row]),
  );
  const memberDaysOff = pro.daysOff.filter(
    (row) => row.user_id === selected.id,
  );
  const hasAnyHours = hoursByWeekday.size > 0;

  return (
    <>
      {params.error && (
        <div className={ui.error}>
          Something went wrong saving that. Please check the fields and try
          again.
        </div>
      )}

      <div
        className={ui.linkRow}
        style={{ flexWrap: "wrap", margin: "4px 0 14px" }}
      >
        {members.map((member) => {
          const active = member.id === selected.id;
          return (
            <Link
              key={member.id}
              href={`/control/bookings/availability?member=${member.id}`}
              className={ui.btnQuiet}
              aria-current={active ? "page" : undefined}
              style={
                active
                  ? {
                      background: "rgba(87, 70, 44, 0.09)",
                      color: "var(--tc-text)",
                      fontWeight: 650,
                    }
                  : undefined
              }
            >
              {member.name}
            </Link>
          );
        })}
      </div>

      <p className={ui.panelHint}>
        Hours are a guide, not a lock: a booking outside{" "}
        {selected.name}&apos;s hours still saves, but it carries a visible
        warning so the team notices.{" "}
        {hasAnyHours
          ? "Days with no hours set below count as days off."
          : "No hours are set for this member yet, so they are treated as always available."}
      </p>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>
          Weekly hours — {selected.name}
        </h2>
        <form action={saveAvailability} className={ui.form}>
          <input type="hidden" name="member_id" value={selected.id} />
          {WEEKDAY_ORDER.map(({ weekday, label }) => {
            const row = hoursByWeekday.get(weekday);
            return (
              <div key={weekday} className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>{label}</span>
                  <span
                    className={ui.linkRow}
                    style={{ alignItems: "center", gap: 8 }}
                  >
                    <input
                      type="checkbox"
                      name={`off_${weekday}`}
                      defaultChecked={!row}
                    />
                    <span className={ui.cardMeta}>Day off</span>
                  </span>
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Starts</span>
                  <input
                    className={ui.input}
                    type="time"
                    name={`start_${weekday}`}
                    defaultValue={row ? row.start_time.slice(0, 5) : "09:00"}
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Ends</span>
                  <input
                    className={ui.input}
                    type="time"
                    name={`end_${weekday}`}
                    defaultValue={row ? row.end_time.slice(0, 5) : "17:00"}
                  />
                </label>
              </div>
            );
          })}
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Save hours
            </button>
          </div>
        </form>
      </section>

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Days off — {selected.name}</h2>
        <p className={ui.panelHint}>
          Single dates — holidays, leave, one-off closures. A booking on one
          of these days carries a warning.
        </p>
        {memberDaysOff.length > 0 ? (
          <div>
            {memberDaysOff.map((dayOff) => (
              <div key={dayOff.id} className={ui.listRow}>
                <div style={{ minWidth: 0 }}>
                  <span className={ui.cellStrong}>
                    {formatDayOffDate(dayOff.date)}
                  </span>
                  {dayOff.note ? (
                    <span className={ui.cardMeta}> · {dayOff.note}</span>
                  ) : null}
                </div>
                <form action={deleteDayOff}>
                  <input type="hidden" name="id" value={dayOff.id} />
                  <input type="hidden" name="member_id" value={selected.id} />
                  <button type="submit" className={ui.btnQuietDanger}>
                    Remove
                  </button>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <p className={ui.cardMeta}>No days off recorded.</p>
        )}
        <form
          action={addDayOff}
          className={ui.form}
          style={{ marginTop: 14 }}
        >
          <input type="hidden" name="member_id" value={selected.id} />
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Date</span>
              <input className={ui.input} type="date" name="date" required />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Note</span>
              <input
                className={ui.input}
                name="note"
                placeholder="Holiday, Annual leave..."
              />
            </label>
          </div>
          <div>
            <button type="submit" className={ui.btnQuiet}>
              Add day off
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
