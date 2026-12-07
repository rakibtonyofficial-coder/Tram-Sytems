
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Blocks,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
  Zap,
  Clock3,
  TrendingUp,
  CircleDot,
  ClipboardList,
  Receipt,
  Globe,
  BellRing,
  UsersRound,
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

type NavChild = {
  name: string;
  href?: string;
};

type NavEntry = {
  name: string;
  icon: IconType;
  href?: string;
  soon?: boolean;
  children?: NavChild[];
};

// Module navigation per the advanced spec (Part 1) — same model as the
// app shell. Entries without an href and without children are modules
// that do not exist yet: disabled "Soon" placeholders, never fake links.
const navigation: NavEntry[] = [
  { name: "Overview", icon: LayoutDashboard, href: "/control/dashboard" },
  {
    name: "CRM",
    icon: Users,
    children: [
      { name: "Contacts", href: "/control/crm/contacts" },
      { name: "Companies", href: "/control/crm/companies" },
      { name: "Leads", href: "/control/crm/leads" },
      { name: "Segments", href: "/control/crm/segments" },
    ],
  },
  {
    name: "Sales",
    icon: TrendingUp,
    children: [
      { name: "Opportunities", href: "/control/sales/opportunities" },
      { name: "Pipelines", href: "/control/sales/pipelines" },
      { name: "Activities", href: "/control/follow-ups" },
      { name: "Proposals", href: "/control/sales/proposals" },
      { name: "Products & Services", href: "/control/products" },
      { name: "Forecasting", href: "/control/sales/forecasting" },
      { name: "Board", href: "/control/pipeline" },
    ],
  },
  {
    name: "Projects",
    icon: FolderKanban,
    children: [
      { name: "All Projects", href: "/control/projects" },
      { name: "Templates", href: "/control/projects/templates" },
      { name: "Milestones", href: "/control/projects/milestones" },
      { name: "Time Tracking", href: "/control/projects/time" },
    ],
  },
  {
    name: "Tasks",
    icon: CheckCircle2,
    children: [
      { name: "My Tasks", href: "/control/tasks" },
      { name: "Team Tasks", href: "/control/tasks/team" },
      { name: "Board", href: "/control/tasks/board" },
      { name: "Calendar", href: "/control/tasks/calendar" },
    ],
  },
  { name: "Conversations", icon: MessageSquare, soon: true },
  {
    name: "Marketing",
    icon: Sparkles,
    children: [
      { name: "Forms", href: "/control/forms" },
      { name: "Pages", href: "/control/pages" },
      { name: "Funnels", href: "/control/funnels" },
      { name: "Campaigns" },
      { name: "Content Calendar" },
      { name: "Social Accounts" },
    ],
  },
  {
    name: "Automation",
    icon: Zap,
    children: [
      { name: "Overview", href: "/control/automation" },
      { name: "Workflows", href: "/control/automation/workflows" },
      { name: "Templates", href: "/control/automation/templates" },
      { name: "Execution Logs", href: "/control/automation/logs" },
    ],
  },
  {
    name: "Finance",
    icon: Receipt,
    children: [
      { name: "Overview", href: "/control/finance" },
      { name: "Invoices", href: "/control/invoices" },
      { name: "Payments", href: "/control/finance/payments" },
      { name: "Expenses", href: "/control/finance/expenses" },
      { name: "Recurring Billing", href: "/control/finance/recurring" },
      { name: "Reports", href: "/control/finance/reports" },
    ],
  },
  {
    name: "Analytics",
    icon: Activity,
    children: [
      { name: "Overview", href: "/control/analytics" },
      { name: "Custom Reports", href: "/control/analytics/reports" },
      { name: "Scheduled Reports", href: "/control/analytics/scheduled" },
    ],
  },
  {
    name: "Team",
    icon: UsersRound,
    children: [
      { name: "Members", href: "/control/team" },
      { name: "Roles & Permissions" },
      { name: "Departments" },
    ],
  },
  { name: "Client Portal", icon: Globe, soon: true },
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

// The dashboard is always the Overview route, so its own href is the
// active one and no module group contains it.
const ACTIVE_HREF = "/control/dashboard";

function isChildActive(href: string) {
  return href === ACTIVE_HREF;
}

function groupsContainingActive() {
  return navigation
    .filter((entry) =>
      entry.children?.some((child) => child.href && isChildActive(child.href)),
    )
    .map((entry) => entry.name);
}

// Close-on-outside-click behaviour for the topbar dropdown menus.
function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open ]);

  return { open, setOpen, ref };
}

const menuPanelStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 10px)",
  right: 0,
  minWidth: 232,
  background: "linear-gradient(145deg, #1c1628, #110d19)",
  border: "1px solid var(--tc-border-bright)",
  borderRadius: 12,
  boxShadow: "0 18px 50px rgba(0,0,0,.55)",
  padding: 6,
  zIndex: 60,
};

const menuLabelStyle: React.CSSProperties = {
  color: "#686071",
  fontSize: 9,
  fontWeight: 750,
  letterSpacing: 1.7,
  padding: "8px 11px 5px",
  margin: 0,
};

const menuDividerStyle: React.CSSProperties = {
  borderTop: "1px solid var(--tc-border)",
  margin: "6px 0",
};

function buildMetrics(stats: DashboardStats) {
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: stats.pipelineCurrency || "USD",
    maximumFractionDigits: 0,
  }).format(stats.pipelineValue);

  return [
    {
      title: "Open pipeline value",
      value: money,
      change: `${stats.openDeals} open`,
      detail: "deals in play",
      icon: CreditCard,
      positive: true,
    },
    {
      title: "Active leads",
      value: String(stats.activeLeads),
      change: "Live count",
      detail: "leads + prospects",
      icon: Users,
      positive: true,
    },
    {
      title: "Companies",
      value: String(stats.companies),
      change: "Live count",
      detail: "in this workspace",
      icon: BriefcaseBusiness,
      positive: true,
    },
    {
      title: "Activities logged",
      value: String(stats.activities),
      change: "Live count",
      detail: "calls, notes, follow ups",
      icon: CheckCircle2,
      positive: true,
    },
  ];
}

const activities = [
  {
    initials: "JD",
    name: "James Davidson",
    action: "submitted a new project inquiry",
    time: "12 min ago",
    color: "purple",
  },
  {
    initials: "SM",
    name: "Sarah Mitchell",
    action: "approved the website redesign",
    time: "48 min ago",
    color: "pink",
  },
  {
    initials: "AK",
    name: "Alex Kim",
    action: "completed 4 project tasks",
    time: "2 hours ago",
    color: "blue",
  },
  {
    initials: "TR",
    name: "Tram Automation",
    action: "sent a follow-up campaign",
    time: "3 hours ago",
    color: "green",
  },
];

const projects = [
  {
    name: "E-commerce Platform",
    client: "James Davidson",
    progress: 78,
    status: "In progress",
    color: "purple",
    deadline: "Dec 12",
  },
  {
    name: "AI Customer Assistant",
    client: "Sarah Mitchell",
    progress: 54,
    status: "In progress",
    color: "blue",
    deadline: "Dec 16",
  },
  {
    name: "Brand Experience",
    client: "Nova Studio",
    progress: 92,
    status: "Review",
    color: "pink",
    deadline: "Dec 09",
  },
];

const chartValues = [32, 45, 39, 58, 48, 66, 55, 72, 63, 83, 68, 94];

function Sidebar({
  collapsed,
  mobileOpen,
  onClose,
  onExpandSidebar,
  workspaceName,
  userName,
  userRole,
  userInitials,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onClose: () => void;
  onExpandSidebar: () => void;
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
}) {
  const [openGroups, setOpenGroups] = useState<string[]>(() =>
    groupsContainingActive(),
  );

  function toggleGroup(name: string) {
    if (collapsed) {
      onExpandSidebar();
      setOpenGroups((previous) =>
        previous.includes(name) ? previous : [...previous, name],
      );
      return;
    }
    setOpenGroups((previous) =>
      previous.includes(name)
        ? previous.filter((group) => group !== name)
        : [...previous, name],
    );
  }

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
          <div className="tc-brand-mark">
            <span />
            <span />
            <span />
          </div>
          {!collapsed && (
            <div className="tc-brand-copy">
              <strong>tram<span>.</span></strong>
              <small>CONTROL CENTER</small>
            </div>
          )}
          <button className="tc-mobile-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <button className="tc-workspace">
          <div className="tc-workspace-icon">T</div>
          {!collapsed && (
            <>
              <div className="tc-workspace-copy">
                <strong>{workspaceName}</strong>
                <span>Agency workspace</span>
              </div>
              <ChevronDown size={15} />
            </>
          )}
        </button>

        <div className="tc-nav-scroll">
          <div className="tc-nav-group">
            {navigation.map((entry) => {
              const Icon = entry.icon;

              if (entry.children) {
                const expanded = openGroups.includes(entry.name);
                return (
                  <div key={entry.name}>
                    <button
                      className="tc-nav-item"
                      title={collapsed ? entry.name : undefined}
                      onClick={() => toggleGroup(entry.name)}
                      aria-expanded={!collapsed && expanded}
                    >
                      <Icon size={18} strokeWidth={1.8} />
                      {!collapsed && <span>{entry.name}</span>}
                      {!collapsed && (
                        <ChevronDown
                          size={15}
                          style={{
                            transform: expanded
                              ? "rotate(0deg)"
                              : "rotate(-90deg)",
                            transition: ".2s ease",
                          }}
                        />
                      )}
                    </button>
                    {!collapsed &&
                      expanded &&
                      entry.children.map((child) =>
                        child.href ? (
                          <Link
                            key={child.name}
                            href={child.href}
                            className={`tc-nav-item ${
                              isChildActive(child.href) ? "tc-nav-active" : ""
                            }`}
                            style={{
                              textDecoration: "none",
                              paddingLeft: 42,
                              height: 38,
                            }}
                          >
                            <span>{child.name}</span>
                          </Link>
                        ) : (
                          <span
                            key={child.name}
                            className="tc-nav-item"
                            aria-disabled="true"
                            style={{
                              paddingLeft: 42,
                              height: 38,
                              cursor: "default",
                              opacity: 0.75,
                            }}
                          >
                            <span>{child.name}</span>
                            <small>Soon</small>
                          </span>
                        ),
                      )}
                  </div>
                );
              }

              if (entry.soon || !entry.href) {
                return (
                  <span
                    key={entry.name}
                    className="tc-nav-item"
                    aria-disabled="true"
                    title={collapsed ? entry.name : undefined}
                    style={{ cursor: "default", opacity: 0.75 }}
                  >
                    <Icon size={18} strokeWidth={1.8} />
                    {!collapsed && <span>{entry.name}</span>}
                    {!collapsed && <small>Soon</small>}
                  </span>
                );
              }

              const active = isChildActive(entry.href);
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

function RevenueChart() {
  return (
    <div className="tc-chart">
      <div className="tc-chart-y">
        <span>$30k</span>
        <span>$20k</span>
        <span>$10k</span>
        <span>$0</span>
      </div>

      <div className="tc-chart-main">
        <div className="tc-chart-grid">
          {[0, 1, 2, 3].map((line) => (
            <div key={line} />
          ))}
        </div>

        <svg
          viewBox="0 0 600 190"
          preserveAspectRatio="none"
          className="tc-chart-svg"
        >
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A879FF" stopOpacity=".3" />
              <stop offset="100%" stopColor="#A879FF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0 145 L55 123 L110 132 L165 91 L220 112 L275 78 L330 99 L385 53 L440 75 L495 32 L550 55 L600 12 L600 190 L0 190 Z"
            fill="url(#revenueFill)"
          />
          <path
            d="M0 145 L55 123 L110 132 L165 91 L220 112 L275 78 L330 99 L385 53 L440 75 L495 32 L550 55 L600 12"
            fill="none"
            stroke="#B68AFF"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="600" cy="12" r="5" fill="#DCC5FF" />
        </svg>

        <div className="tc-chart-months">
          {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(
            (month) => <span key={month}>{month}</span>
          )}
        </div>
      </div>
    </div>
  );
}

type DashboardClientProps = {
  workspaceName: string;
  userName: string;
  userRole: string;
  stats: DashboardStats;
  notificationCount?: number;
  userEmail?: string | null;
  workspaces?: ShellWorkspace[];
  activeWorkspaceId?: string;
};

export default function ControlDashboard({
  workspaceName,
  userName,
  userRole,
  stats,
  notificationCount = 0,
  userEmail = null,
  workspaces,
  activeWorkspaceId,
}: DashboardClientProps) {
  const metrics = buildMetrics(stats);
  const userInitials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [period, setPeriod] = useState("12 months");
  const {
    open: createOpen,
    setOpen: setCreateOpen,
    ref: createRef,
  } = useMenu();
  const {
    open: profileOpen,
    setOpen: setProfileOpen,
    ref: profileRef,
  } = useMenu();

  return (
    <div className="tc-app">
      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onExpandSidebar={() => setCollapsed(false)}
        workspaceName={workspaceName}
        userName={userName}
        userRole={userRole}
        userInitials={userInitials}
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
                    background: "#ad80ff",
                    color: "#fff",
                    fontSize: 10,
                    fontWeight: 700,
                    display: "grid",
                    placeItems: "center",
                    boxShadow: "0 0 9px rgba(173,128,255,.8)",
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
                              <Check size={15} style={{ color: "#ad80ff" }} />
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
                      <Check size={15} style={{ color: "#ad80ff" }} />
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
          <section className="tc-welcome">
            <div>
              <div className="tc-eyebrow">
                <span className="tc-live-dot" />
                YOUR BUSINESS AT A GLANCE
              </div>
              <h1>Good evening<span>,</span> <em>{userName.split(/\s+/)[0]}.</em></h1>
              <p>Here's what's happening across your workspace today.</p>
            </div>

            <div className="tc-welcome-actions">
              <button className="tc-button tc-button-secondary">
                <CalendarDays size={16} />
                <span>Dec 06, 2026</span>
              </button>
              <button className="tc-button tc-button-primary">
                <Plus size={17} />
                Create new
              </button>
            </div>
          </section>

          <section className="tc-metrics">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <article className="tc-glass tc-metric-card" key={metric.title}>
                  <div className="tc-metric-top">
                    <span>{metric.title}</span>
                    <div className="tc-metric-icon"><Icon size={18} /></div>
                  </div>
                  <div className="tc-metric-value">{metric.value}</div>
                  <div className="tc-metric-bottom">
                    <span className="tc-positive">
                      <ArrowUpRight size={14} /> {metric.change}
                    </span>
                    <span>{metric.detail}</span>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="tc-main-grid">
            <article className="tc-glass tc-revenue-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">PERFORMANCE</span>
                  <h2>Revenue overview</h2>
                  <p>Track your business growth over time.</p>
                </div>
                <select
                  className="tc-period-select"
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                >
                  <option>12 months</option>
                  <option>30 days</option>
                  <option>7 days</option>
                </select>
              </div>

              <div className="tc-revenue-total">
                <strong>$24,580.00</strong>
                <span><ArrowUpRight size={14} /> 18.6%</span>
                <small>compared to previous period</small>
              </div>

              <RevenueChart />
            </article>

            <article className="tc-glass tc-activity-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">LIVE UPDATES</span>
                  <h2>Recent activity</h2>
                  <p>What's happening in your workspace.</p>
                </div>
                <button className="tc-more-button" aria-label="More activity options">
                  <MoreHorizontal size={20} />
                </button>
              </div>

              <div className="tc-activity-list">
                {activities.map((activity) => (
                  <div className="tc-activity-item" key={activity.name}>
                    <div className={`tc-activity-avatar ${activity.color}`}>
                      {activity.initials}
                    </div>
                    <div className="tc-activity-copy">
                      <p><strong>{activity.name}</strong> {activity.action}</p>
                      <span><Clock3 size={12} /> {activity.time}</span>
                    </div>
                  </div>
                ))}
              </div>
              <button className="tc-view-all">View all activity <ArrowUpRight size={14} /></button>
            </article>
          </section>

          <section className="tc-bottom-grid">
            <article className="tc-glass tc-project-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">DELIVERY</span>
                  <h2>Active projects</h2>
                  <p>Keep track of what's being built.</p>
                </div>
                <button className="tc-text-button">View all <ArrowUpRight size={14} /></button>
              </div>

              <div className="tc-project-table">
                <div className="tc-project-table-head">
                  <span>PROJECT</span>
                  <span>PROGRESS</span>
                  <span>STATUS</span>
                  <span>DEADLINE</span>
                </div>

                {projects.map((project) => (
                  <div className="tc-project-row" key={project.name}>
                    <div className="tc-project-name">
                      <div className={`tc-project-symbol ${project.color}`}>
                        <FolderKanban size={17} />
                      </div>
                      <div>
                        <strong>{project.name}</strong>
                        <small>{project.client}</small>
                      </div>
                    </div>
                    <div className="tc-project-progress">
                      <div><span style={{ width: `${project.progress}%` }} /></div>
                      <small>{project.progress}%</small>
                    </div>
                    <div><span className={`tc-status ${project.color}`}>{project.status}</span></div>
                    <div className="tc-deadline">{project.deadline}</div>
                  </div>
                ))}
              </div>
            </article>

            <article className="tc-glass tc-focus-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">YOUR PRIORITIES</span>
                  <h2>Today's focus</h2>
                </div>
                <CircleDot size={19} className="tc-focus-icon" />
              </div>

              <div className="tc-focus-progress">
                <div className="tc-focus-ring">
                  <div>
                    <strong>68%</strong>
                    <span>complete</span>
                  </div>
                </div>
                <div>
                  <strong>17 of 25</strong>
                  <span>tasks completed</span>
                </div>
              </div>

              <div className="tc-focus-bar"><span /></div>
              <div className="tc-focus-footer">
                <span><CheckCircle2 size={14} /> 17 completed</span>
                <span><Clock3 size={14} /> 8 remaining</span>
              </div>
              <button className="tc-focus-button">Open task manager <ArrowUpRight size={15} /></button>
            </article>
          </section>

          <footer className="tc-footer">
            <span>© 2026 Tram Systems</span>
            <span>TRAM CONTROL <i /> YOUR BUSINESS, IN SYNC.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
