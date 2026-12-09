import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type {
  MemberType,
  WorkspaceInvite,
  WorkspaceMembership,
  WorkspaceRole,
} from "@/types/control/workspace";
import {
  changeMemberRole,
  createInvite,
  removeMember,
  revokeInvite,
} from "./actions";
import ComingSoonStrip from "../ui/coming-soon";
import {
  CalendarDays,
  CircleDot,
  Link2,
  Mail,
  Network,
  Tag,
  User,
  Users,
} from "lucide-react";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  forbidden: "Only workspace owners and admins can manage the team.",
  "protected-member":
    "That member cannot be changed — the workspace owner is protected, and you cannot change or remove yourself.",
  "member-not-found": "That member is no longer part of this workspace.",
  "invalid-role": "Please choose a valid role.",
  "invalid-email": "Please enter a valid email address.",
  "invite-failed": "The invite could not be created. Please try again.",
  "update-failed": "The role change could not be saved. Please try again.",
  "remove-failed": "The member could not be removed. Please try again.",
  "revoke-failed": "The invite could not be revoked. Please try again.",
};

const ROLE_OPTIONS: Array<Exclude<WorkspaceRole, "owner">> = [
  "admin",
  "manager",
  "member",
  "client",
];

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
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const canManage = context.role === "owner" || context.role === "admin";

  // Members of this workspace. The select degrades to the base
  // columns when the People migration has not run yet (same pattern
  // as the People page), so Type and Department read as defaults
  // instead of breaking the page.
  let peopleReady = true;
  let members: MemberRow[] = [];
  let membersError = false;
  const fullMembers = await supabase
    .from("workspace_members")
    .select(
      "id, workspace_id, user_id, role, created_at, member_type, department_id"
    )
    .eq("workspace_id", context.workspace.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (fullMembers.error) {
    peopleReady = false;
    const baseMembers = await supabase
      .from("workspace_members")
      .select("id, workspace_id, user_id, role, created_at")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: true })
      .limit(200);
    // The "tables not live" notice only fires when even the base
    // query fails — a missing People column alone must not show it.
    membersError = baseMembers.error != null;
    members = ((baseMembers.data ?? []) as WorkspaceMembership[]).map(
      (row) => ({
        ...row,
        member_type: "employee" as MemberType,
        department_id: null,
      })
    );
  } else {
    members = (fullMembers.data ?? []) as MemberRow[];
  }

  // Department names for the members table.
  const departmentName = new Map<string, string>();
  if (peopleReady) {
    const { data: departmentRows } = await supabase
      .from("departments")
      .select("id, name")
      .eq("workspace_id", context.workspace.id);
    for (const row of departmentRows ?? []) {
      departmentName.set(row.id as string, row.name as string);
    }
  }

  // Display names from profiles (emails are not exposed there).
  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in(
      "id",
      members.map((member) => member.user_id)
    );

  const names = new Map<string, string>();
  for (const profile of profileRows ?? []) {
    if (profile.full_name) names.set(profile.id, profile.full_name);
  }

  // Invites (only rendered for owners/admins; RLS also
  // restricts the table to owner/admin/manager).
  let invites: WorkspaceInvite[] = [];
  if (canManage) {
    const { data: inviteRows } = await supabase
      .from("workspace_invites")
      .select("*")
      .eq("workspace_id", context.workspace.id)
      .order("created_at", { ascending: false })
      .limit(200);
    invites = (inviteRows ?? []) as WorkspaceInvite[];
  }

  const pendingInvites = invites.filter((invite) => invite.status === "pending");
  const inviteHistory = invites
    .filter((invite) => invite.status !== "pending")
    .slice(0, 10);

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Users size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Team</h1>
        </div>
      </div>

      <p className={ui.summaryLine}>
        <strong>{members.length}</strong> member
        {members.length === 1 ? "" : "s"} in {context.workspace.name}
        {canManage && pendingInvites.length > 0
          ? ` · ${pendingInvites.length} invite${pendingInvites.length === 1 ? "" : "s"} waiting to be accepted`
          : ""}
      </p>

      {membersError && (
        <div className={ui.notice}>
          The team tables are not live on Supabase yet. Run the team migration
          (supabase/migrations) in the Supabase SQL Editor, then reload this
          page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}
      {params.saved && (
        <div className={ui.notice}>Saved — the team has been updated.</div>
      )}

      <ComingSoonStrip />

      <section className={ui.plainSection}>
        <h2 className={ui.plainSectionTitle}>Members</h2>
        <p className={ui.panelHint}>
          {canManage
            ? "Owners and admins can change roles and remove members. The workspace owner is protected."
            : "You can see everyone in this workspace. Roles are managed by the workspace owner and admins."}
        </p>
        <div className={ui.dbWrap}>
          <table className={ui.dbTable}>
            <colgroup>
              <col style={{ minWidth: 200 }} />
              <col style={{ minWidth: 110 }} />
              <col style={{ minWidth: 120 }} />
              <col style={{ minWidth: 150 }} />
              <col style={{ minWidth: 120 }} />
              {canManage && <col style={{ minWidth: 260 }} />}
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className={ui.dbTh}>
                    <User size={13} /> Name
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
                    <CalendarDays size={13} /> Joined
                  </span>
                </th>
                {canManage && <th>Manage</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const isSelf = member.user_id === context.userId;
                const manageable = canManage && member.role !== "owner" && !isSelf;
                return (
                  <tr key={member.id}>
                    <td>
                      <span className={ui.cellStrong}>
                        {names.get(member.user_id) ?? "Team member"}
                      </span>
                      {isSelf && <span className={ui.cellMuted}> · You</span>}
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
                    <td className={ui.cellMuted}>{formatDate(member.created_at)}</td>
                    {canManage && (
                      <td>
                        {manageable ? (
                          <div className={ui.linkRow}>
                            <form action={changeMemberRole} className={ui.linkRow}>
                              <input
                                type="hidden"
                                name="membership_id"
                                value={member.id}
                              />
                              <select
                                className={ui.select}
                                name="role"
                                defaultValue={member.role}
                                style={{ width: 130 }}
                                aria-label="New role"
                              >
                                {ROLE_OPTIONS.map((role) => (
                                  <option key={role} value={role}>
                                    {role}
                                  </option>
                                ))}
                              </select>
                              <button type="submit" className={ui.btnQuiet}>
                                Save
                              </button>
                            </form>
                            <form action={removeMember}>
                              <input
                                type="hidden"
                                name="membership_id"
                                value={member.id}
                              />
                              <button type="submit" className={ui.btnQuietDanger}>
                                Remove
                              </button>
                            </form>
                          </div>
                        ) : (
                          <span className={ui.cellMuted}>
                            {member.role === "owner" ? "Workspace owner" : "—"}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {canManage ? (
        <>
          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>Invite a team member</h2>
            <p className={ui.panelHint}>
              Create an invite and share the link with them. The link works for
              7 days and can only be accepted by the person whose account email
              matches the invited address. No email is sent automatically yet —
              copy the link from the list below once the invite is created.
            </p>
            <form action={createInvite} className={ui.form}>
              <div className={ui.formRow}>
                <label className={ui.field}>
                  <span className={ui.label}>Email address *</span>
                  <input
                    className={ui.input}
                    type="email"
                    name="email"
                    required
                    placeholder="teammate@company.com"
                  />
                </label>
                <label className={ui.field}>
                  <span className={ui.label}>Role</span>
                  <select className={ui.select} name="role" defaultValue="member">
                    {ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div>
                <button type="submit" className={ui.btnPrimary}>
                  Create invite
                </button>
              </div>
            </form>
          </section>

          <section className={ui.plainSection}>
            <h2 className={ui.plainSectionTitle}>Pending invites</h2>
            <p className={ui.panelHint}>
              Share the link with the invited person. Revoking a link stops it
              from being accepted.
            </p>
            {pendingInvites.length === 0 ? (
              <div className={ui.emptyPlain}>
                <p className={ui.emptyPlainTitle}>No pending invites</p>
                <p className={ui.emptyPlainText}>
                  Invites you create will appear here with their shareable
                  links.
                </p>
              </div>
            ) : (
              <div className={ui.dbWrap}>
                <table className={ui.dbTable}>
                  <colgroup>
                    <col style={{ minWidth: 200 }} />
                    <col style={{ minWidth: 110 }} />
                    <col style={{ minWidth: 320 }} />
                    <col style={{ minWidth: 120 }} />
                    <col style={{ minWidth: 90 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>
                        <span className={ui.dbTh}>
                          <Mail size={13} /> Email
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <CircleDot size={13} /> Role
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <Link2 size={13} /> Invite link
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <CalendarDays size={13} /> Expires
                        </span>
                      </th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingInvites.map((invite) => (
                      <tr key={invite.id}>
                        <td className={ui.cellStrong}>{invite.email}</td>
                        <td>
                          <span className={`${ui.badge} ${roleBadgeClass(invite.role)}`}>
                            {invite.role}
                          </span>
                        </td>
                        <td>
                          <input
                            className={`${ui.input} ${ui.mono}`}
                            readOnly
                            value={`/join/${invite.token}`}
                            style={{ width: 300 }}
                            aria-label={`Invite link for ${invite.email}`}
                          />
                        </td>
                        <td className={ui.cellMuted}>
                          {formatDate(invite.expires_at)}
                        </td>
                        <td>
                          <form action={revokeInvite}>
                            <input type="hidden" name="id" value={invite.id} />
                            <button type="submit" className={ui.btnQuietDanger}>
                              Revoke
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {inviteHistory.length > 0 && (
            <section className={ui.plainSection}>
              <h2 className={ui.plainSectionTitle}>Invite history</h2>
              <p className={ui.panelHint}>The most recent completed invites.</p>
              <div className={ui.dbWrap}>
                <table className={ui.dbTable}>
                  <colgroup>
                    <col style={{ minWidth: 220 }} />
                    <col style={{ minWidth: 110 }} />
                    <col style={{ minWidth: 120 }} />
                    <col style={{ minWidth: 130 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>
                        <span className={ui.dbTh}>
                          <Mail size={13} /> Email
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <CircleDot size={13} /> Role
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <CircleDot size={13} /> Status
                        </span>
                      </th>
                      <th>
                        <span className={ui.dbTh}>
                          <CalendarDays size={13} /> Invited
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {inviteHistory.map((invite) => (
                      <tr key={invite.id}>
                        <td className={ui.cellMuted}>{invite.email}</td>
                        <td className={ui.cellMuted}>{invite.role}</td>
                        <td>
                          <span
                            className={`${ui.badge} ${
                              invite.status === "accepted" ? ui.badgeGreen : ""
                            }`}
                          >
                            {invite.status}
                          </span>
                        </td>
                        <td className={ui.cellMuted}>
                          {formatDate(invite.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : (
        <div className={ui.notice}>
          Invites are managed by the workspace owner and admins. Ask an admin
          if you need to bring someone into this workspace.
        </div>
      )}
    </main>
  );
}
