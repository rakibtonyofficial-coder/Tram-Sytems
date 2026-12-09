import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  addDays,
  entryMinutes,
  formatMinutes,
  mondayOf,
} from "@/lib/control/people";
import type {
  MemberType,
  WorkspaceMembership,
  WorkspaceRole,
} from "@/types/control/workspace";
import {
  CircleDot,
  Clock,
  Hash,
  Network,
  Tag,
  User,
  Users,
} from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  "member-not-found": "That person is no longer part of this workspace.",
};

function roleBadgeClass(role: WorkspaceRole): string {
  switch (role) {
    case "owner":
      return ui.badgePurple;
    case "admin":
      return ui.badgeGreen;
    case "manager":
      return ui.badgeAmber;
    default:
      return "";
  }
}

function typeBadgeClass(type: MemberType): string {
  switch (type) {
    case "freelancer":
      return ui.badgeAmber;
    case "contractor":
      return ui.badgeGreen;
    default:
      return "";
  }
}

const TYPE_LABELS: Record<MemberType, string> = {
  employee: "Employee",
  freelancer: "Freelancer",
  contractor: "Contractor",
};

type MemberRow = WorkspaceMembership & {
  member_type: MemberType;
  department_id: string | null;
  capacity_hours: number | string;
};

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;
  const workspaceId = context.workspace.id;

  // Members with their people fields. The select degrades to
  // the base columns when the People migration has not run
  // yet, and the page says so instead of breaking.
  let peopleReady = true;
  let memberRows: MemberRow[] = [];
  const full = await supabase
    .from("workspace_members")
    .select(
      "id, workspace_id, user_id, role, created_at, member_type, department_id, capacity_hours, hourly_rate_cents, rate_currency"
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (full.error) {
    peopleReady = false;
    const base = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: true })
      .limit(200);
    memberRows = ((base.data ?? []) as WorkspaceMembership[]).map((row) => ({
      ...row,
      member_type: "employee" as MemberType,
      department_id: null,
      capacity_hours: 40,
    }));
  } else {
    memberRows = (full.data ?? []) as MemberRow[];
  }

  const memberIds = memberRows.map((member) => member.user_id);

  // Display names from profiles (emails are not exposed there;
  // only the signed-in user's own email is known, via context).
  const nameById = new Map<string, string>();
  if (memberIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", memberIds);
    for (const profile of profileRows ?? []) {
      if (profile.full_name) nameById.set(profile.id, profile.full_name);
    }
  }

  // Departments for name lookup.
  const departmentName = new Map<string, string>();
  if (peopleReady) {
    const { data: departmentRows } = await supabase
      .from("departments")
      .select("id, name")
      .eq("workspace_id", workspaceId);
    for (const row of departmentRows ?? []) {
      departmentName.set(row.id as string, row.name as string);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const weekStart = mondayOf(today);
  const weekEnd = addDays(weekStart, 6);
  const nowMs = new Date().getTime();

  // Open + overdue task counts per member (one query, grouped
  // in memory; done and cancelled are not "open").
  const openCount = new Map<string, number>();
  const overdueCount = new Map<string, number>();
  if (memberIds.length > 0) {
    const { data: taskRows } = await supabase
      .from("tasks")
      .select("assigned_to, status, due_date")
      .eq("workspace_id", workspaceId)
      .in("assigned_to", memberIds)
      .not("status", "in", "(done,cancelled)")
      .limit(2000);
    for (const row of taskRows ?? []) {
      const userId = row.assigned_to as string;
      openCount.set(userId, (openCount.get(userId) ?? 0) + 1);
      if (row.due_date && (row.due_date as string) < today) {
        overdueCount.set(userId, (overdueCount.get(userId) ?? 0) + 1);
      }
    }
  }

  // Hours logged this week per member: stopped entries inside
  // the week plus running timers counted up to now.
  const weekMinutes = new Map<string, number>();
  if (memberIds.length > 0) {
    const [{ data: stoppedRows }, { data: runningRows }] = await Promise.all([
      supabase
        .from("time_entries")
        .select("user_id, minutes, started_at")
        .eq("workspace_id", workspaceId)
        .in("user_id", memberIds)
        .gte("logged_on", weekStart)
        .lte("logged_on", weekEnd)
        .not("minutes", "is", null)
        .limit(2000),
      supabase
        .from("time_entries")
        .select("user_id, minutes, started_at")
        .eq("workspace_id", workspaceId)
        .in("user_id", memberIds)
        .is("minutes", null)
        .limit(500),
    ]);
    for (const row of [...(stoppedRows ?? []), ...(runningRows ?? [])]) {
      const userId = row.user_id as string;
      weekMinutes.set(
        userId,
        (weekMinutes.get(userId) ?? 0) + entryMinutes(row, nowMs)
      );
    }
  }

  const totalOpen = memberRows.reduce(
    (sum, member) => sum + (openCount.get(member.user_id) ?? 0),
    0
  );
  const totalOverdue = memberRows.reduce(
    (sum, member) => sum + (overdueCount.get(member.user_id) ?? 0),
    0
  );

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Users size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>People</h1>
        </div>
        <div className={ui.headerActions}>
          <Link href="/control/team/departments" className={ui.btnGhost}>
            Departments →
          </Link>
        </div>
      </div>

      <p className={ui.summaryLine}>
        <strong>{memberRows.length}</strong> people in{" "}
        {context.workspace.name} — employees, freelancers and contractors,
        with this week&apos;s load against their capacity ·{" "}
        <strong>{totalOpen}</strong> open tasks across the team ·{" "}
        <strong>{totalOverdue}</strong> overdue
      </p>

      {!peopleReady && (
        <div className={ui.notice}>
          People fields (type, department, capacity, rates) arrive with the
          People &amp; Projects migration — run
          supabase/migrations/20261207007000_people_projects.sql in the
          Supabase SQL Editor, then reload this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}

      <div className={ui.dbWrap}>
        <table className={ui.dbTable}>
          <colgroup>
            <col style={{ minWidth: 220 }} />
            <col style={{ minWidth: 110 }} />
            <col style={{ minWidth: 120 }} />
            <col style={{ minWidth: 150 }} />
            <col style={{ minWidth: 130 }} />
            <col style={{ minWidth: 220 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <span className={ui.dbTh}>
                  <User size={13} /> Person
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <CircleDot size={13} /> Role
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Tag size={13} /> Type
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Network size={13} /> Department
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Hash size={13} /> Open tasks
                </span>
              </th>
              <th>
                <span className={ui.dbTh}>
                  <Clock size={13} /> This week vs capacity
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {memberRows.map((member) => {
              const isSelf = member.user_id === context.userId;
              const open = openCount.get(member.user_id) ?? 0;
              const overdue = overdueCount.get(member.user_id) ?? 0;
              const logged = weekMinutes.get(member.user_id) ?? 0;
              const capacityHours = Number(member.capacity_hours) || 40;
              const capacityMinutes = Math.round(capacityHours * 60);
              const pct =
                capacityMinutes > 0
                  ? Math.min(100, Math.round((logged / capacityMinutes) * 100))
                  : 0;
              return (
                <tr key={member.id}>
                  <td>
                    <Link href={`/control/team/people/${member.user_id}`}>
                      {nameById.get(member.user_id) ?? "Team member"}
                    </Link>
                    {isSelf && <span className={ui.cellMuted}> · You</span>}
                    {isSelf && context.email && (
                      <span className={ui.cellMuted}> · {context.email}</span>
                    )}
                  </td>
                  <td>
                    <span className={`${ui.badge} ${roleBadgeClass(member.role)}`}>
                      {member.role}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`${ui.badge} ${typeBadgeClass(member.member_type)}`}
                    >
                      {TYPE_LABELS[member.member_type]}
                    </span>
                  </td>
                  <td className={ui.cellMuted}>
                    {member.department_id
                      ? (departmentName.get(member.department_id) ??
                        "Department")
                      : "—"}
                  </td>
                  <td>
                    <span className={ui.cellStrong}>{open}</span>
                    {overdue > 0 && (
                      <span style={{ color: "#B42318" }}>
                        {" "}
                        · {overdue} overdue
                      </span>
                    )}
                  </td>
                  <td style={{ minWidth: 190 }}>
                    <div
                      className={ui.linkRow}
                      style={{ justifyContent: "space-between" }}
                    >
                      <span className={ui.cellMuted}>
                        {formatMinutes(logged)} of {capacityHours}h
                      </span>
                      <span className={ui.cellMuted}>{pct}%</span>
                    </div>
                    <div className={ui.progressTrack} style={{ marginTop: 6 }}>
                      <div
                        className={ui.progressFill}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className={ui.panelHint}>
        Open a person to see their tasks, projects and — for freelancers and
        contractors with a rate set — an estimated pay figure for the month.
      </p>
    </main>
  );
}
