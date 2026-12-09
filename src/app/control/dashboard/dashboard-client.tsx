
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Blocks,
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  FileText,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Phone,
  Plus,
  Search,
  Settings2,
  Sparkles,
  StickyNote,
  Users,
  X,
  Zap,
  TrendingUp,
  CircleDot,
  ClipboardList,
  Receipt,
  Globe,
  BellRing,
  UserPlus,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  signOutAction,
  switchWorkspaceAction,
} from "@/app/control/ui/account-actions";

export type DashboardStats = {
  activeLeads: number;
  openDeals: number;
  pipelineValue: number;
  pipelineCurrency: string;
  companies: number;
  activities: number;
};

type IconType = typeof LayoutDashboard;

type NavEntry = {
  name: string;
  icon: IconType;
  href?: string;
  soon?: boolean;
};

// Flat sidebar (navigation merge) — same model as the app shell:
// one entry per main feature, no children or expanders; a
// section's sub-features live in the section's own in-page view
// bar. Entries without an href are modules that do not exist
// yet: disabled "Soon" placeholders, never fake links.
const navigation: NavEntry[] = [
  { name: "Overview", icon: LayoutDashboard, href: "/control/dashboard" },
  { name: "CRM", icon: Users, href: "/control/crm/contacts" },
  { name: "Pipeline", icon: TrendingUp, href: "/control/pipeline" },
  { name: "Projects", icon: FolderKanban, href: "/control/projects" },
  { name: "Tasks", icon: CheckCircle2, href: "/control/tasks" },
  { name: "Bookings", icon: CalendarDays, href: "/control/bookings" },
  { name: "Docs & Files", icon: FileText, href: "/control/docs-files" },
  { name: "Conversations", icon: MessageSquare, soon: true },
  { name: "Websites", icon: Globe, href: "/control/websites" },
  { name: "Automation", icon: Zap, href: "/control/automation" },
  { name: "Finance", icon: Receipt, href: "/control/finance" },
  { name: "Analytics", icon: Activity, href: "/control/analytics" },
  { name: "AI Assistant", icon: Sparkles, soon: true },
  { name: "Team", icon: UsersRound, href: "/control/team" },
  { name: "Client Portal", icon: Globe, href: "/control/portal" },
  { name: "Integrations", icon: Blocks, soon: true },
  { name: "Settings", icon: Settings2, href: "/control/settings" },
];

const createItems: { name: string; href: string; icon: IconType }[] = [
  { name: "Contact", href: "/control/crm/contacts", icon: Users },
  { name: "Company", href: "/control/crm/companies", icon: BriefcaseBusiness },
  { name: "Deal", href: "/control/pipeline", icon: TrendingUp },
  { name: "Project", href: "/control/projects", icon: FolderKanban },
  { name: "Task", href: "/control/tasks", icon: CheckCircle2 },
  { name: "Follow-up", href: "/control/follow-ups", icon: BellRing },
  { name: "Invoice", href: "/control/invoices", icon: Receipt },
  { name: "Form", href: "/control/forms", icon: ClipboardList },
  { name: "Page", href: "/control/pages", icon: Globe },
];

export type ShellWorkspace = {
  id: string;
  name: string;
  role: string;
};

// The dashboard is always the Overview route, so the Overview
// entry is the active one and nothing else lights up.
const ACTIVE_HREF = "/control/dashboard";

function isEntryActive(entry: NavEntry) {
  return entry.href === ACTIVE_HREF;
}

// Close-on-outside-click behaviour for the topbar dropdown menus.
// `anchorRef` marks a second trigger element as "inside" the menu:
// the sidebar workspace switcher opens the profile menu but lives
// outside the topbar wrapper, so without this its own mousedown
// would close the menu before its click could toggle it.
function useMenu(anchorRef?: React.RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, anchorRef]);

  return { open, setOpen, ref };
}

const menuPanelStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 10px)",
  right: 0,
  minWidth: 232,
  /* Glass popover: frosted white with a hairline edge, matching
     the topbar/sidebar chrome. */
  background: "rgba(255, 255, 255, 0.85)",
  backdropFilter: "blur(16px) saturate(1.5)",
  WebkitBackdropFilter: "blur(16px) saturate(1.5)",
  border: "1px solid rgba(33, 29, 25, 0.08)",
  borderRadius: 12,
  boxShadow: "0 18px 50px rgba(45,35,28,.16)",
  padding: 6,
  zIndex: 60,
};

const menuLabelStyle: React.CSSProperties = {
  color: "#9A8F83",
  fontSize: 10.5,
  fontWeight: 750,
  letterSpacing: 1.7,
  padding: "8px 11px 5px",
  margin: 0,
};

const menuDividerStyle: React.CSSProperties = {
  borderTop: "1px solid var(--tc-border)",
  margin: "6px 0",
};

export type DashboardRevenue = {
  currency: string;
  /** All-time collected total, in cents, headline currency only. */
  totalAllTime: number;
  /** Last 24 months (oldest → newest), totals in cents. */
  monthly: { label: string; total: number }[];
  /** Last 30 days (oldest → newest), totals in cents. */
  daily: { date: string; total: number }[];
  last30: number;
  prev30: number;
  last7: number;
  prev7: number;
};

export type DashboardActivityItem = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  createdAt: string;
  authorName: string | null;
  entityName: string | null;
};

export type DashboardProjectItem = {
  id: string;
  name: string;
  icon: string | null;
  companyName: string | null;
  status: string;
  dueDate: string | null;
  /** Real task counts behind the progress figure (cancelled excluded). */
  taskDone: number;
  taskTotal: number;
  /** Done tasks ÷ total tasks (cancelled excluded), 0–100. */
  progress: number;
};

export type DashboardTodayTask = {
  id: string;
  title: string;
  status: string;
  /** YYYY-MM-DD, always set (the query filters out undated tasks). */
  dueDate: string;
  projectId: string | null;
  projectName: string | null;
  overdue: boolean;
};

export type DashboardTodayFollowUp = {
  id: string;
  title: string;
  type: string;
  dueAt: string;
  /** Resolved name of the linked contact, company or deal, if any. */
  linkedName: string | null;
  overdue: boolean;
};

export type DashboardOutstanding = {
  /** Headline-currency balance across effectively sent/overdue invoices (status derived from the money), in cents. */
  amountCents: number;
  currency: string;
  /** "Plus €… in EUR · …" for other currencies, Finance-style, or null. */
  plusNote: string | null;
  /** Invoices with a balance still to pay, across all currencies. */
  invoiceCount: number;
};

function formatMoneyCents(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "EUR",
  }).format(cents / 100);
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const ACTIVITY_ICONS: Record<string, IconType> = {
  call: Phone,
  meeting: CalendarDays,
  email: Mail,
  task: CheckCircle2,
  note: StickyNote,
  follow_up: BellRing,
  form_submission: ClipboardList,
};

const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  not_started: "Not started",
  active: "In progress",
  on_hold: "On hold",
  at_risk: "At risk",
  archived: "Archived",
};

const TASK_STATUS_LABELS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "In review",
  blocked: "Blocked",
};

/** "Due today", or "Overdue by N days" from the UTC date string. */
function taskDueLabel(task: DashboardTodayTask): string {
  if (!task.overdue) return "Due today";
  const [year, month, day] = task.dueDate.split("-").map(Number);
  if (!year || !month || !day) return "Overdue";
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((todayUtc - Date.UTC(year, month - 1, day)) / 86400000);
  if (days <= 0) return "Due today";
  return days === 1 ? "Overdue by 1 day" : `Overdue by ${days} days`;
}

/** "Due today · 3:00 PM", or "Overdue by N days" (local calendar days). */
function followUpDueLabel(followUp: DashboardTodayFollowUp): string {
  const due = new Date(followUp.dueAt);
  if (Number.isNaN(due.getTime())) return "";
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round(
    (dueDay.getTime() - startToday.getTime()) / 86400000,
  );
  if (diffDays < 0) {
    return diffDays === -1
      ? "Overdue by 1 day"
      : `Overdue by ${-diffDays} days`;
  }
  const time = due.toLocaleTimeString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `Due today · ${time}`;
}

function formatDeadline(dueDate: string | null): string {
  if (!dueDate) return "No due date";
  const parsed = new Date(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "No due date";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function Sidebar({
  collapsed,
  mobileOpen,
  onClose,
  workspaceName,
  userName,
  userRole,
  userInitials,
  workspaceMenuOpen,
  workspaceButtonRef,
  onWorkspaceClick,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onClose: () => void;
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
  workspaceMenuOpen: boolean;
  workspaceButtonRef: React.RefObject<HTMLButtonElement | null>;
  onWorkspaceClick: () => void;
}) {
  return (
    <>
      {mobileOpen && (
        <button
          aria-label="Close navigation overlay"
          onClick={onClose}
          className="tc-overlay"
        />
      )}

      <aside
        className={`tc-sidebar ${collapsed ? "tc-sidebar-collapsed" : ""} ${
          mobileOpen ? "tc-sidebar-mobile-open" : ""
        }`}
      >
        <div className="tc-brand">
          <div className="tc-brand-mark">T</div>
          {!collapsed && (
            <div className="tc-brand-copy">
              <strong>Tram <span>Control</span></strong>
              <small>BUSINESS OS</small>
            </div>
          )}
          <button className="tc-mobile-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <button type="button" className="tc-workspace" ref={workspaceButtonRef} aria-expanded={workspaceMenuOpen} onClick={onWorkspaceClick}>
          <div className="tc-workspace-icon">T</div>
          {!collapsed && (
            <>
              <div className="tc-workspace-copy">
                <strong>{workspaceName}</strong>
                <span>Workspace</span>
              </div>
              <ChevronsUpDown size={14} />
            </>
          )}
        </button>

        {!collapsed ? (
          <form
            action="/control/search"
            method="get"
            role="search"
            className="tc-side-search"
            style={{ margin: "0 0 10px" }}
          >
            <Search size={15} />
            <input
              name="q"
              type="text"
              placeholder="Search"
              aria-label="Search"
            />
          </form>
        ) : (
          <Link
            href="/control/search"
            className="tc-side-search tc-side-search-collapsed"
            aria-label="Search"
          >
            <Search size={16} />
          </Link>
        )}

        <div className="tc-nav-scroll">
          <div className="tc-nav-group">
            {navigation.map((entry) => {
              const Icon = entry.icon;

              if (entry.soon || !entry.href) {
                return (
                  <span
                    key={entry.name}
                    className="tc-nav-item tc-nav-disabled"
                    aria-disabled="true"
                    title={collapsed ? `${entry.name} — coming soon` : undefined}
                  >
                    <Icon size={18} strokeWidth={1.8} />
                    {!collapsed && <span>{entry.name}</span>}
                    {!collapsed && <small>Soon</small>}
                  </span>
                );
              }

              const active = isEntryActive(entry);
              return (
                <Link
                  key={entry.name}
                  href={entry.href}
                  className={`tc-nav-item ${active ? "tc-nav-active" : ""}`}
                  title={collapsed ? entry.name : undefined}
                  style={{ textDecoration: "none" }}
                >
                  <Icon size={18} strokeWidth={1.8} />
                  {!collapsed && <span>{entry.name}</span>}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="tc-sidebar-bottom">
          {!collapsed && (
            <div className="tc-profile">
              <div className="tc-avatar tc-avatar-owner">{userInitials}</div>
              <div className="tc-profile-copy">
                <strong>{userName}</strong>
                <span>{userRole}</span>
              </div>
              <MoreHorizontal size={19} />
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

type DashboardClientProps = {
  workspaceName: string;
  userName: string;
  userRole: string;
  stats: DashboardStats;
  revenue: DashboardRevenue;
  recentActivity: DashboardActivityItem[];
  activeProjects: DashboardProjectItem[];
  todaysFocus: { completed: number; remaining: number };
  todayTasks: DashboardTodayTask[];
  todayFollowUps: DashboardTodayFollowUp[];
  followUpsDueCount: number;
  outstanding: DashboardOutstanding;
  newLeadsThisWeek: number;
  notificationCount?: number;
  userEmail?: string | null;
  workspaces?: ShellWorkspace[];
  activeWorkspaceId?: string;
};

const QUICK_ACTIONS: { name: string; href: string; icon: IconType }[] = [
  { name: "New task", href: "/control/tasks", icon: CheckCircle2 },
  { name: "New contact", href: "/control/crm/contacts", icon: Users },
  { name: "New deal", href: "/control/pipeline", icon: TrendingUp },
  { name: "New invoice", href: "/control/invoices", icon: Receipt },
];

export default function ControlDashboard({
  workspaceName,
  userName,
  userRole,
  stats,
  revenue,
  recentActivity,
  activeProjects,
  todaysFocus,
  todayTasks,
  todayFollowUps,
  followUpsDueCount,
  outstanding,
  newLeadsThisWeek,
  notificationCount = 0,
  userEmail = null,
  workspaces,
  activeWorkspaceId,
}: DashboardClientProps) {
  const userInitials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Greeting header: real local time and the signed-in user's first
  // name, exactly as the previous header computed them.
  const now = new Date();
  const greetingWord =
    now.getHours() < 12
      ? "Good morning"
      : now.getHours() < 17
        ? "Good afternoon"
        : "Good evening";
  const firstName = userName.split(/\s+/)[0] ?? userName;
  const dateLine = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const monthName = now.toLocaleDateString("en-GB", { month: "long" });

  // One-line day summary, built only from real counts: a segment
  // appears only when its count is non-zero.
  const summarySegments: string[] = [];
  if (todaysFocus.remaining > 0) {
    summarySegments.push(
      `${todaysFocus.remaining} task${todaysFocus.remaining === 1 ? "" : "s"} due today`,
    );
  }
  if (followUpsDueCount > 0) {
    summarySegments.push(
      `${followUpsDueCount} follow-up${followUpsDueCount === 1 ? "" : "s"} waiting`,
    );
  }
  if (outstanding.amountCents > 0) {
    summarySegments.push(
      `${formatMoneyCents(outstanding.amountCents, outstanding.currency)} waiting to be paid`,
    );
  }
  const daySummary =
    summarySegments.length > 0
      ? summarySegments.join(" · ")
      : "Nothing is waiting on you today.";

  const todayEmpty = todayTasks.length === 0 && todayFollowUps.length === 0;
  // The revenue RPC's monthly buckets are calendar months, so the
  // last one is this month's collected total (headline currency).
  const moneyInThisMonth =
    revenue.monthly[revenue.monthly.length - 1]?.total ?? 0;
  const pipelineMoney = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: stats.pipelineCurrency || "EUR",
    maximumFractionDigits: 0,
  }).format(stats.pipelineValue);

  const profileAnchorRef = useRef<HTMLButtonElement>(null);
  const {
    open: createOpen,
    setOpen: setCreateOpen,
    ref: createRef,
  } = useMenu();
  const {
    open: profileOpen,
    setOpen: setProfileOpen,
    ref: profileRef,
  } = useMenu(profileAnchorRef);

  return (
    <div className="tc-app">
      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        workspaceName={workspaceName}
        userName={userName}
        userRole={userRole}
        userInitials={userInitials}
        workspaceMenuOpen={profileOpen}
        workspaceButtonRef={profileAnchorRef}
        onWorkspaceClick={() => {
          setCreateOpen(false);
          setProfileOpen(!profileOpen);
        }}
      />

      <main className="tc-main">
        <header className="tc-topbar">
          <div className="tc-topbar-left">
            <button
              className="tc-icon-button tc-desktop-toggle"
              onClick={() => setCollapsed(!collapsed)}
              aria-label="Toggle sidebar"
            >
              <Menu size={19} />
            </button>
            <button
              className="tc-icon-button tc-mobile-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="tc-breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={14} />
              <strong>Overview</strong>
            </div>
          </div>

          <div className="tc-topbar-right">
            <form
              action="/control/search"
              method="get"
              role="search"
              className="tc-search"
              style={{ margin: 0 }}
            >
              <Search size={16} />
              <input
                name="q"
                type="text"
                placeholder="Search contacts, deals, projects…"
                aria-label="Search"
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  color: "var(--tc-text)",
                  fontSize: 12,
                  fontFamily: "inherit",
                }}
              />
            </form>

            <div ref={createRef} style={{ position: "relative" }}>
              <button
                className="tc-icon-button"
                aria-label="Create"
                aria-expanded={createOpen}
                onClick={() => {
                  setProfileOpen(false);
                  setCreateOpen(!createOpen);
                }}
              >
                <Plus size={18} />
              </button>
              {createOpen && (
                <div style={menuPanelStyle}>
                  <p style={menuLabelStyle}>CREATE</p>
                  {createItems.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <Link
                        key={item.name}
                        href={item.href}
                        className="tc-nav-item"
                        style={{ textDecoration: "none", height: 38 }}
                        onClick={() => setCreateOpen(false)}
                      >
                        <ItemIcon size={16} strokeWidth={1.8} />
                        <span>{item.name}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <Link
              href="/control/notifications"
              className="tc-icon-button tc-notification"
              aria-label="Notifications"
              style={{ textDecoration: "none" }}
            >
              <Bell size={18} />
              {notificationCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -5,
                    right: -5,
                    minWidth: 17,
                    height: 17,
                    padding: "0 5px",
                    borderRadius: 9,
                    background: "#A82024",
                    color: "#fff",
                    fontSize: 10,
                    fontWeight: 700,
                    display: "grid",
                    placeItems: "center",
                    boxShadow: "0 0 9px rgba(180, 35, 24,.8)",
                  }}
                >
                  {notificationCount > 99 ? "99+" : notificationCount}
                </span>
              )}
            </Link>

            <div ref={profileRef} style={{ position: "relative" }}>
              <button
                className="tc-top-avatar"
                aria-label="Account menu"
                aria-expanded={profileOpen}
                style={{ border: "none", cursor: "pointer", padding: 0 }}
                onClick={() => {
                  setCreateOpen(false);
                  setProfileOpen(!profileOpen);
                }}
              >
                {userInitials}
              </button>
              {profileOpen && (
                <div style={{ ...menuPanelStyle, minWidth: 264 }}>
                  <div style={{ padding: "10px 11px 6px" }}>
                    <strong
                      style={{ display: "block", fontSize: 13, color: "var(--tc-text)" }}
                    >
                      {userName}
                    </strong>
                    {userEmail && (
                      <span
                        style={{
                          display: "block",
                          fontSize: 11,
                          color: "var(--tc-muted)",
                          marginTop: 2,
                        }}
                      >
                        {userEmail}
                      </span>
                    )}
                    <span
                      style={{
                        display: "block",
                        fontSize: 11,
                        color: "var(--tc-muted)",
                        marginTop: 2,
                      }}
                    >
                      {userRole} · {workspaceName}
                    </span>
                  </div>

                  <div style={menuDividerStyle} />
                  <p style={menuLabelStyle}>WORKSPACES</p>
                  {workspaces && workspaces.length > 0 ? (
                    workspaces.map((workspace) => {
                      const isCurrent = activeWorkspaceId
                        ? workspace.id === activeWorkspaceId
                        : workspace.name === workspaceName;
                      return (
                        <form
                          key={workspace.id}
                          action={switchWorkspaceAction}
                          style={{ margin: 0 }}
                        >
                          <input
                            type="hidden"
                            name="workspace_id"
                            value={workspace.id}
                          />
                          <button
                            type="submit"
                            className="tc-nav-item"
                            style={{ height: 38 }}
                          >
                            <span>{workspace.name}</span>
                            <small
                              style={{
                                background: "transparent",
                                color: "var(--tc-muted)",
                                padding: 0,
                              }}
                            >
                              {workspace.role}
                            </small>
                            {isCurrent && (
                              <Check size={15} style={{ color: "#A82024" }} />
                            )}
                          </button>
                        </form>
                      );
                    })
                  ) : (
                    <div
                      className="tc-nav-item"
                      style={{ height: 38, cursor: "default" }}
                    >
                      <span>{workspaceName}</span>
                      <Check size={15} style={{ color: "#A82024" }} />
                    </div>
                  )}

                  <div style={menuDividerStyle} />
                  <Link
                    href="/control/team"
                    className="tc-nav-item"
                    style={{ textDecoration: "none", height: 38 }}
                    onClick={() => setProfileOpen(false)}
                  >
                    <UsersRound size={16} strokeWidth={1.8} />
                    <span>Team</span>
                  </Link>
                  <Link
                    href="/control/settings"
                    className="tc-nav-item"
                    style={{ textDecoration: "none", height: 38 }}
                    onClick={() => setProfileOpen(false)}
                  >
                    <Settings2 size={16} strokeWidth={1.8} />
                    <span>Settings</span>
                  </Link>
                  <form action={signOutAction} style={{ margin: 0 }}>
                    <button
                      type="submit"
                      className="tc-nav-item"
                      style={{ height: 38 }}
                    >
                      <LogOut size={16} strokeWidth={1.8} />
                      <span>Sign out</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="tc-content">
          <div className="tc-home">
            <header className="tc-home-greeting">
              <h1>
                {greetingWord}, {firstName}.
              </h1>
              <p className="tc-home-date">{dateLine}</p>
              <p className="tc-home-summary">{daySummary}</p>
            </header>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <CalendarCheck2 size={19} /> Today
              </h2>
              {todayEmpty ? (
                <p className="tc-home-clear">
                  Nothing due today. You are clear.
                  {todaysFocus.completed > 0
                    ? ` You already finished ${todaysFocus.completed} task${todaysFocus.completed === 1 ? "" : "s"} today.`
                    : ""}
                </p>
              ) : (
                <>
                  {todayTasks.length > 0 && (
                    <>
                      <h3 className="tc-home-group-label">Your tasks</h3>
                      <div className="tc-home-rows">
                        {todayTasks.map((task) => (
                          <Link
                            key={task.id}
                            href={
                              task.projectId
                                ? `/control/projects/${task.projectId}/tasks/${task.id}`
                                : "/control/tasks"
                            }
                            className="tc-home-row"
                          >
                            <span className="tc-home-row-icon">
                              <CheckCircle2 size={17} />
                            </span>
                            <span className="tc-home-row-main">
                              <strong>{task.title}</strong>
                              <span>
                                {[
                                  task.projectName,
                                  TASK_STATUS_LABELS[task.status] ?? task.status,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <span
                              className={`tc-home-row-side${task.overdue ? " tc-home-overdue" : ""}`}
                            >
                              {taskDueLabel(task)}
                            </span>
                          </Link>
                        ))}
                      </div>
                      {todaysFocus.remaining > todayTasks.length && (
                        <Link href="/control/tasks" className="tc-home-more">
                          See all {todaysFocus.remaining} tasks{" "}
                          <ArrowUpRight size={14} />
                        </Link>
                      )}
                    </>
                  )}

                  {todayFollowUps.length > 0 && (
                    <>
                      <h3 className="tc-home-group-label">Follow-ups</h3>
                      <div className="tc-home-rows">
                        {todayFollowUps.map((followUp) => {
                          const FollowUpIcon =
                            ACTIVITY_ICONS[followUp.type] ?? BellRing;
                          return (
                            <Link
                              key={followUp.id}
                              href="/control/follow-ups"
                              className="tc-home-row"
                            >
                              <span className="tc-home-row-icon">
                                <FollowUpIcon size={17} />
                              </span>
                              <span className="tc-home-row-main">
                                <strong>{followUp.title}</strong>
                                {followUp.linkedName && (
                                  <span>{followUp.linkedName}</span>
                                )}
                              </span>
                              <span
                                className={`tc-home-row-side${followUp.overdue ? " tc-home-overdue" : ""}`}
                              >
                                {followUpDueLabel(followUp)}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                      {followUpsDueCount > todayFollowUps.length && (
                        <Link href="/control/follow-ups" className="tc-home-more">
                          See all {followUpsDueCount} follow-ups{" "}
                          <ArrowUpRight size={14} />
                        </Link>
                      )}
                    </>
                  )}
                </>
              )}
            </section>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <Wallet size={19} /> Money
              </h2>
              <div className="tc-home-money">
                <Link href="/control/finance" className="tc-home-figure">
                  <span className="tc-home-figure-label">
                    Money in this month
                  </span>
                  <strong>
                    {formatMoneyCents(moneyInThisMonth, revenue.currency)}
                  </strong>
                  <span className="tc-home-figure-sub">
                    Paid by clients in {monthName}
                  </span>
                </Link>
                <Link href="/control/invoices" className="tc-home-figure">
                  <span className="tc-home-figure-label">
                    Waiting to be paid
                  </span>
                  <strong>
                    {formatMoneyCents(outstanding.amountCents, outstanding.currency)}
                  </strong>
                  <span className="tc-home-figure-sub">
                    {outstanding.invoiceCount > 0
                      ? `${outstanding.invoiceCount} unpaid invoice${outstanding.invoiceCount === 1 ? "" : "s"}${outstanding.plusNote ? ` · ${outstanding.plusNote}` : ""}`
                      : "Nothing outstanding — every sent invoice is settled"}
                  </span>
                </Link>
              </div>
              <p className="tc-home-line">
                Open pipeline:{" "}
                <Link href="/control/pipeline">
                  {pipelineMoney} across {stats.openDeals} open deal
                  {stats.openDeals === 1 ? "" : "s"}
                </Link>
              </p>
            </section>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <Zap size={19} /> Quick actions
              </h2>
              <div className="tc-home-actions">
                {QUICK_ACTIONS.map((action) => {
                  const ActionIcon = action.icon;
                  return (
                    <Link
                      key={action.name}
                      href={action.href}
                      className="tc-home-action"
                    >
                      <span className="tc-home-action-icon">
                        <ActionIcon size={19} />
                      </span>
                      <span>{action.name}</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <FolderKanban size={19} /> Active projects
              </h2>
              {activeProjects.length === 0 ? (
                <p className="tc-home-empty">
                  No active projects yet.{" "}
                  <Link href="/control/projects">
                    Start your first project
                  </Link>
                </p>
              ) : (
                <>
                  <div className="tc-home-rows">
                    {activeProjects.map((project) => (
                      <Link
                        key={project.id}
                        href={`/control/projects/${project.id}`}
                        className="tc-home-row tc-home-project-row"
                      >
                        <span className="tc-home-project-icon">
                          {project.icon ?? <FolderKanban size={19} />}
                        </span>
                        <span className="tc-home-row-main">
                          <strong>{project.name}</strong>
                          <span>
                            {[
                              project.companyName,
                              PROJECT_STATUS_LABELS[project.status] ??
                                project.status,
                              project.dueDate
                                ? `Due ${formatDeadline(project.dueDate)}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <span className="tc-home-project-progress">
                          <span>
                            {project.taskTotal > 0
                              ? `${project.taskDone} of ${project.taskTotal} tasks done`
                              : "No tasks yet"}
                          </span>
                          <span className="tc-home-progress-track">
                            <span
                              className="tc-home-progress-fill"
                              style={{ width: `${project.progress}%` }}
                            />
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                  <Link href="/control/projects" className="tc-home-more">
                    View all projects <ArrowUpRight size={14} />
                  </Link>
                </>
              )}
            </section>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <Activity size={19} /> Recent activity
              </h2>
              {recentActivity.length === 0 ? (
                <p className="tc-home-empty">
                  No activity yet — actions across your workspace will
                  appear here.
                </p>
              ) : (
                <ul className="tc-home-timeline">
                  {recentActivity.map((activity) => {
                    const ActivityIcon =
                      ACTIVITY_ICONS[activity.type] ?? CircleDot;
                    const displayName =
                      activity.authorName ?? activity.entityName ?? "Workspace";
                    return (
                      <li key={activity.id} className="tc-home-timeline-item">
                        <span className="tc-home-timeline-dot">
                          <ActivityIcon size={15} />
                        </span>
                        <p className="tc-home-timeline-copy">
                          <strong>{displayName}</strong> {activity.title}
                          {activity.authorName && activity.entityName
                            ? ` — ${activity.entityName}`
                            : ""}
                        </p>
                        <span className="tc-home-timeline-time">
                          {relativeTime(activity.createdAt)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="tc-home-section">
              <h2 className="tc-home-heading">
                <UserPlus size={19} /> New leads
              </h2>
              <p className="tc-home-line">
                <strong>{newLeadsThisWeek}</strong> new lead
                {newLeadsThisWeek === 1 ? "" : "s"} this week ·{" "}
                {stats.activeLeads} active lead
                {stats.activeLeads === 1 ? "" : "s"} in total.{" "}
                <Link href="/control/crm/leads">See leads</Link>
              </p>
            </section>

            <footer className="tc-footer">
              <span>© 2026 Tram Systems</span>
              <span>BRAND YOU BRAIN <i /> YOUR BUSINESS, IN SYNC.</span>
            </footer>
          </div>
        </div>
      </main>
    </div>
  );
}
