import Link from "next/link";
import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import { markAllNotificationsRead, markNotificationRead } from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const DAY_MS = 24 * 60 * 60 * 1000;

type AttentionItem = {
  key: string;
  badgeLabel: string;
  badgeClass: string;
  title: string;
  meta: string;
  href: string;
};

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
};

function localDateString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function overdueLabel(due: Date, startToday: Date): string {
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round((dueDay.getTime() - startToday.getTime()) / DAY_MS);
  if (diffDays === -1) return "1 day overdue";
  if (diffDays < -1) return `${-diffDays} days overdue`;
  return "Due today";
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function relativeTime(iso: string, now: Date): string {
  const diffMs = now.getTime() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function typeBadge(type: string): { label: string; cls: string } {
  switch (type) {
    case "task_assigned":
      return { label: "Task assigned", cls: `${ui.badge} ${ui.badgePurple}` };
    case "deal_won":
      return { label: "Deal won", cls: `${ui.badge} ${ui.badgeGreen}` };
    case "deal_lost":
      return { label: "Deal lost", cls: `${ui.badge} ${ui.badgeRed}` };
    case "payment_received":
      return { label: "Payment", cls: `${ui.badge} ${ui.badgeGreen}` };
    case "follow_up_due":
      return { label: "Follow-up", cls: `${ui.badge} ${ui.badgeAmber}` };
    default:
      return { label: type.replace(/_/g, " "), cls: ui.badge };
  }
}

const titleLinkStyle = {
  color: "var(--tc-text)",
  fontWeight: 650,
  textDecoration: "none",
} as const;

export default async function NotificationsPage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStr = localDateString(now);

  // "Needs attention" is computed live from the source tables — nothing
  // is stored for it. The stored notifications list below it is the
  // per-user event feed. Every query fails softly (for example before
  // the notifications migration has been run) and renders as empty.
  const [followUpsResult, tasksResult, invoicesResult, notificationsResult] =
    await Promise.all([
      supabase
        .from("activities")
        .select("id, title, due_at")
        .eq("workspace_id", workspaceId)
        .not("due_at", "is", null)
        .lt("due_at", now.toISOString())
        .is("completed_at", null)
        .not("activity_type", "in", "(note,form_submission)")
        .order("due_at", { ascending: true })
        .limit(5),
      supabase
        .from("tasks")
        .select("id, title, due_date")
        .eq("workspace_id", workspaceId)
        .not("due_date", "is", null)
        .lt("due_date", todayStr)
        .neq("status", "done")
        .order("due_date", { ascending: true })
        .limit(5),
      supabase
        .from("invoices")
        .select("id, number, due_date")
        .eq("workspace_id", workspaceId)
        .in("status", ["sent", "overdue"])
        .not("due_date", "is", null)
        .lt("due_date", todayStr)
        .order("due_date", { ascending: true })
        .limit(5),
      supabase
        .from("notifications")
        .select("id, type, title, body, link, is_read, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

  const attention: AttentionItem[] = [];

  for (const activity of followUpsResult.data ?? []) {
    const due = new Date(activity.due_at as string);
    attention.push({
      key: `follow-up-${activity.id}`,
      badgeLabel: "Overdue follow-up",
      badgeClass: `${ui.badge} ${ui.badgeRed}`,
      title: activity.title as string,
      meta: `${overdueLabel(due, startToday)} · ${formatDay(activity.due_at as string)}`,
      href: "/control/follow-ups",
    });
  }

  for (const task of tasksResult.data ?? []) {
    const due = new Date(`${task.due_date as string}T00:00:00`);
    attention.push({
      key: `task-${task.id}`,
      badgeLabel: "Overdue task",
      badgeClass: `${ui.badge} ${ui.badgeRed}`,
      title: task.title as string,
      meta: `${overdueLabel(due, startToday)} · ${formatDay(task.due_date as string)}`,
      href: "/control/tasks",
    });
  }

  for (const invoice of invoicesResult.data ?? []) {
    const due = new Date(`${invoice.due_date as string}T00:00:00`);
    attention.push({
      key: `invoice-${invoice.id}`,
      badgeLabel: "Overdue invoice",
      badgeClass: `${ui.badge} ${ui.badgeAmber}`,
      title: `Invoice ${invoice.number as string}`,
      meta: `${overdueLabel(due, startToday)} · ${formatDay(invoice.due_date as string)}`,
      href: `/control/invoices/${invoice.id}`,
    });
  }

  const notifications = (notificationsResult.data ?? []) as NotificationRow[];
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const allClear = attention.length === 0 && notifications.length === 0;

  return (
    <div className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Notifications</p>
          <h1 className={ui.title}>
            Notifications, <em>nothing missed.</em>
          </h1>
          <p className={ui.subtitle}>
            Overdue work that needs attention, plus every assignment, deal
            outcome and payment recorded for you.
          </p>
        </div>
        {unreadCount > 0 ? (
          <div className={ui.headerActions}>
            <form action={markAllNotificationsRead}>
              <button type="submit" className={ui.btnGhost}>
                Mark all read
              </button>
            </form>
          </div>
        ) : null}
      </header>

      {allClear ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>You&apos;re all caught up.</p>
          <p className={ui.emptyText}>
            Nothing is overdue, and no new assignments, deal outcomes or
            payments are waiting for you.
          </p>
        </div>
      ) : (
        <>
          {attention.length > 0 ? (
            <section className={ui.panel}>
              <h2 className={ui.panelTitle}>Needs attention</h2>
              <p className={ui.panelHint}>
                Computed live from follow-ups, tasks and invoices — these
                clear themselves once the work is done.
              </p>
              <div>
                {attention.map((item) => (
                  <div key={item.key} className={ui.listRow}>
                    <div className={ui.linkRow}>
                      <span className={item.badgeClass}>{item.badgeLabel}</span>
                      <Link href={item.href} style={titleLinkStyle}>
                        {item.title}
                      </Link>
                    </div>
                    <span className={ui.cellMuted}>{item.meta}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className={ui.panel}>
            <h2 className={ui.panelTitle}>Notifications</h2>
            <p className={ui.panelHint}>
              {notifications.length === 0
                ? "No notifications yet — assignments, deal outcomes and payments will land here."
                : unreadCount > 0
                  ? `${unreadCount} unread of ${notifications.length} shown.`
                  : `${notifications.length} shown, all read.`}
            </p>
            <div>
              {notifications.map((notification) => {
                const badge = typeBadge(notification.type);
                return (
                  <div key={notification.id} className={ui.listRow}>
                    <div
                      style={{
                        display: "flex",
                        gap: 12,
                        alignItems: "flex-start",
                        minWidth: 0,
                      }}
                    >
                      {!notification.is_read ? (
                        <span
                          aria-label="Unread"
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 999,
                            background: "#ff4d4d",
                            marginTop: 6,
                            flexShrink: 0,
                          }}
                        />
                      ) : null}
                      <div>
                        <div className={ui.linkRow}>
                          <span className={badge.cls}>{badge.label}</span>
                          {notification.link ? (
                            <Link
                              href={notification.link}
                              style={titleLinkStyle}
                            >
                              {notification.title}
                            </Link>
                          ) : (
                            <span style={{ fontWeight: 650 }}>
                              {notification.title}
                            </span>
                          )}
                        </div>
                        {notification.body ? (
                          <p
                            className={ui.cellMuted}
                            style={{ margin: "4px 0 0" }}
                          >
                            {notification.body}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className={ui.linkRow}>
                      <span className={ui.cellMuted}>
                        {relativeTime(notification.created_at, now)}
                      </span>
                      {!notification.is_read ? (
                        <form action={markNotificationRead}>
                          <input
                            type="hidden"
                            name="id"
                            value={notification.id}
                          />
                          <button
                            type="submit"
                            className={`${ui.btnGhost} ${ui.btnSmall}`}
                          >
                            Mark read
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
