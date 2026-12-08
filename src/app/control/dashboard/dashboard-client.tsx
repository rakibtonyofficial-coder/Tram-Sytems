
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
  ChevronsUpDown,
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
    name: "Websites",
    icon: Globe,
    children: [
      { name: "Hub", href: "/control/websites" },
      { name: "Pages", href: "/control/pages" },
      { name: "Funnels", href: "/control/funnels" },
      { name: "Templates", href: "/control/pages/templates" },
    ],
  },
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
  { name: "AI Assistant", icon: Sparkles, soon: true },
  {
    name: "Team",
    icon: UsersRound,
    children: [
      { name: "Members", href: "/control/team" },
      { name: "People", href: "/control/team/people" },
      { name: "Roles & Permissions" },
      { name: "Departments", href: "/control/team/departments" },
    ],
  },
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
  background: "linear-gradient(145deg, #F4EEE3, #FFFFFF)",
  border: "1px solid var(--tc-border-bright)",
  borderRadius: 12,
  boxShadow: "0 18px 50px rgba(0,0,0,.55)",
  padding: 6,
  zIndex: 60,
};

const menuLabelStyle: React.CSSProperties = {
  color: "#9A8F83",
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
    currency: stats.pipelineCurrency || "EUR",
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
  companyName: string | null;
  status: string;
  dueDate: string | null;
  /** Done tasks ÷ total tasks (cancelled excluded), 0–100. */
  progress: number;
};

function formatMoneyCents(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "EUR",
  }).format(cents / 100);
}

function formatCompactCents(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "EUR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(cents / 100);
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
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

const ACTIVITY_COLORS: Record<string, string> = {
  call: "blue",
  meeting: "purple",
  email: "pink",
  task: "green",
  note: "purple",
  follow_up: "pink",
};

const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  not_started: "Not started",
  active: "In progress",
  on_hold: "On hold",
  at_risk: "At risk",
  archived: "Archived",
};

const PROJECT_STATUS_COLORS: Record<string, string> = {
  planning: "blue",
  not_started: "blue",
  active: "purple",
  on_hold: "pink",
  at_risk: "pink",
  archived: "blue",
};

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
  onExpandSidebar,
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
  onExpandSidebar: () => void;
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
  workspaceMenuOpen: boolean;
  workspaceButtonRef: React.RefObject<HTMLButtonElement | null>;
  onWorkspaceClick: () => void;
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

  // Header click: navigate to the section's first page AND open the
  // group in the same click (the chevron alone toggles without
  // navigating — see toggleGroup).
  function openGroup(name: string) {
    if (collapsed) {
      onExpandSidebar();
    }
    setOpenGroups((previous) =>
      previous.includes(name) ? previous : [...previous, name],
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

              if (entry.children) {
                const expanded = openGroups.includes(entry.name);
                return (
                  <div key={entry.name}>
                    {(() => {
                      const firstHref = entry.children.find(
                        (child) => child.href,
                      )?.href;
                      if (!firstHref) {
                        return (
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
                        );
                      }
                      return (
                        <div
                          className="tc-nav-item"
                          title={collapsed ? entry.name : undefined}
                        >
                          <Link
                            href={firstHref}
                            className="tc-nav-main"
                            style={{ textDecoration: "none" }}
                            onClick={() => openGroup(entry.name)}
                          >
                            <Icon size={18} strokeWidth={1.8} />
                            {!collapsed && <span>{entry.name}</span>}
                          </Link>
                          {!collapsed && (
                            <button
                              type="button"
                              className="tc-nav-toggle"
                              onClick={() => toggleGroup(entry.name)}
                              aria-expanded={expanded}
                              aria-label={`Toggle ${entry.name} submenu`}
                            >
                              <ChevronDown
                                size={15}
                                style={{
                                  transform: expanded
                                    ? "rotate(0deg)"
                                    : "rotate(-90deg)",
                                  transition: ".2s ease",
                                }}
                              />
                            </button>
                          )}
                        </div>
                      );
                    })()}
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
                              paddingLeft: 38,
                              height: 34,
                            }}
                          >
                            <span>{child.name}</span>
                          </Link>
                        ) : (
                          <span
                            key={child.name}
                            className="tc-nav-item tc-nav-disabled"
                            aria-disabled="true"
                            style={{
                              paddingLeft: 38,
                              height: 34,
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

function RevenueChart({
  values,
  labels,
  currency,
}: {
  values: number[];
  labels: string[];
  currency: string;
}) {
  const width = 600;
  const height = 190;
  const topPad = 16;
  const bottomPad = 26;
  const max = Math.max(...values, 0);
  const count = values.length;

  // Points are normalized to the series max; an all-zero series sits
  // flat on the baseline instead of pretending to have a shape.
  const points = values.map((value, index) => {
    const x = count <= 1 ? width : (index * width) / (count - 1);
    const y =
      max === 0
        ? height - bottomPad
        : topPad + (1 - value / max) * (height - topPad - bottomPad);
    return [x, y] as const;
  });
  const linePath = points
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${width} ${height} L0 ${height} Z`;
  const lastPoint = points[points.length - 1];
  const yLabels = [max, (max * 2) / 3, max / 3, 0];

  return (
    <div className="tc-chart">
      <div className="tc-chart-y">
        {yLabels.map((value, index) => (
          <span key={index}>{formatCompactCents(value, currency)}</span>
        ))}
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
              <stop offset="0%" stopColor="#C93435" stopOpacity=".3" />
              <stop offset="100%" stopColor="#C93435" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#revenueFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="#C93435"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {lastPoint && (
            <circle cx={lastPoint[0]} cy={lastPoint[1]} r="5" fill="#C93435" />
          )}
        </svg>

        <div className="tc-chart-months">
          {labels.map((label, index) => (
            <span key={index}>{label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function dayLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

type RevenueView = {
  total: number;
  previous: number;
  values: number[];
  labels: string[];
};

function revenueViewFor(period: string, revenue: DashboardRevenue): RevenueView {
  if (period === "30 days") {
    return {
      total: revenue.last30,
      previous: revenue.prev30,
      values: revenue.daily.map((day) => day.total),
      labels: revenue.daily.map((day) => dayLabel(day.date)),
    };
  }
  if (period === "7 days") {
    const lastSeven = revenue.daily.slice(-7);
    return {
      total: revenue.last7,
      previous: revenue.prev7,
      values: lastSeven.map((day) => day.total),
      labels: lastSeven.map((day) => dayLabel(day.date)),
    };
  }
  // "12 months": the last 12 monthly buckets, compared against the
  // prior 12 the server sent along for exactly this purpose.
  const lastTwelve = revenue.monthly.slice(-12);
  const priorTwelve = revenue.monthly.slice(0, 12);
  return {
    total: lastTwelve.reduce((sum, month) => sum + month.total, 0),
    previous: priorTwelve.reduce((sum, month) => sum + month.total, 0),
    values: lastTwelve.map((month) => month.total),
    labels: lastTwelve.map((month) => month.label),
  };
}

function changeChip(
  total: number,
  previous: number,
): { label: string; positive: boolean } | null {
  if (total === 0 && previous === 0) return null;
  if (previous === 0) return { label: "New", positive: true };
  const pct = ((total - previous) / Math.abs(previous)) * 100;
  return { label: `${Math.abs(pct).toFixed(1)}%`, positive: pct >= 0 };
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
  revenue,
  recentActivity,
  activeProjects,
  todaysFocus,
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
  const revenueView = revenueViewFor(period, revenue);
  const revenueChange = changeChip(revenueView.total, revenueView.previous);
  const revenueSeriesEmpty = revenueView.values.every((value) => value === 0);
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
        onExpandSidebar={() => setCollapsed(false)}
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
          <section className="tc-welcome">
            <div>
              <div className="tc-eyebrow">
                <span className="tc-live-dot" />
                YOUR BUSINESS AT A GLANCE
              </div>
              <h1>{(() => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; })()}<span>,</span> <em>{userName.split(/\s+/)[0]}.</em></h1>
              <p>Here’s what’s happening across your workspace today.</p>
            </div>

            <div className="tc-welcome-actions">
              <button className="tc-button tc-button-secondary">
                <CalendarDays size={16} />
                <span>{new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}</span>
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
                <strong>
                  {formatMoneyCents(revenueView.total, revenue.currency)}
                </strong>
                {revenueChange &&
                  (revenueChange.positive ? (
                    <span>
                      <ArrowUpRight size={14} /> {revenueChange.label}
                    </span>
                  ) : (
                    <span>
                      <ArrowDownRight size={14} /> {revenueChange.label}
                    </span>
                  ))}
                <small>compared to previous period</small>
              </div>
              {revenueSeriesEmpty && (
                <p
                  style={{
                    margin: "2px 0 0",
                    fontSize: 12,
                    color: "var(--tc-muted)",
                  }}
                >
                  {revenue.totalAllTime === 0
                    ? "No payments recorded yet"
                    : "No payments in this period"}
                </p>
              )}

              <RevenueChart
                values={revenueView.values}
                labels={revenueView.labels}
                currency={revenue.currency}
              />
            </article>

            <article className="tc-glass tc-activity-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">LIVE UPDATES</span>
                  <h2>Recent activity</h2>
                  <p>What’s happening in your workspace.</p>
                </div>
                <button className="tc-more-button" aria-label="More activity options">
                  <MoreHorizontal size={20} />
                </button>
              </div>

              <div className="tc-activity-list">
                {recentActivity.length === 0 ? (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      color: "var(--tc-muted)",
                      lineHeight: 1.6,
                    }}
                  >
                    No activity yet — actions across your workspace will
                    appear here.
                  </p>
                ) : (
                  recentActivity.map((activity) => {
                    const displayName =
                      activity.authorName ?? activity.entityName ?? "Workspace";
                    return (
                      <div className="tc-activity-item" key={activity.id}>
                        <div
                          className={`tc-activity-avatar ${
                            ACTIVITY_COLORS[activity.type] ?? "purple"
                          }`}
                        >
                          {initialsOf(displayName)}
                        </div>
                        <div className="tc-activity-copy">
                          <p>
                            <strong>{displayName}</strong> {activity.title}
                            {activity.authorName && activity.entityName
                              ? ` — ${activity.entityName}`
                              : ""}
                          </p>
                          <span>
                            <Clock3 size={12} />{" "}
                            {relativeTime(activity.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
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
                  <p>Keep track of what’s being built.</p>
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

                {activeProjects.length === 0 ? (
                  <p
                    style={{
                      margin: 0,
                      padding: "14px 2px 4px",
                      fontSize: 12.5,
                      color: "var(--tc-muted)",
                    }}
                  >
                    No active projects yet.
                  </p>
                ) : (
                  activeProjects.map((project) => {
                    const color =
                      PROJECT_STATUS_COLORS[project.status] ?? "purple";
                    return (
                      <div className="tc-project-row" key={project.id}>
                        <div className="tc-project-name">
                          <div className={`tc-project-symbol ${color}`}>
                            <FolderKanban size={17} />
                          </div>
                          <div>
                            <strong>{project.name}</strong>
                            <small>{project.companyName ?? "No company"}</small>
                          </div>
                        </div>
                        <div className="tc-project-progress">
                          <div><span style={{ width: `${project.progress}%` }} /></div>
                          <small>{project.progress}%</small>
                        </div>
                        <div>
                          <span className={`tc-status ${color}`}>
                            {PROJECT_STATUS_LABELS[project.status] ??
                              project.status}
                          </span>
                        </div>
                        <div className="tc-deadline">
                          {formatDeadline(project.dueDate)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>

            <article className="tc-glass tc-focus-card">
              <div className="tc-section-heading">
                <div>
                  <span className="tc-card-kicker">YOUR PRIORITIES</span>
                  <h2>Today’s focus</h2>
                </div>
                <CircleDot size={19} className="tc-focus-icon" />
              </div>

              <div className="tc-focus-progress">
                <div
                  className="tc-focus-ring"
                  style={{
                    background: `conic-gradient(#C93435 0deg ${Math.round(
                      (todaysFocus.completed + todaysFocus.remaining > 0
                        ? (todaysFocus.completed /
                            (todaysFocus.completed + todaysFocus.remaining)) *
                          100
                        : 0) * 3.6,
                    )}deg, rgba(87, 70, 44, .10) 0deg 360deg)`,
                  }}
                >
                  <div>
                    <strong>
                      {todaysFocus.completed + todaysFocus.remaining > 0
                        ? `${Math.round(
                            (todaysFocus.completed /
                              (todaysFocus.completed + todaysFocus.remaining)) *
                              100,
                          )}%`
                        : "—"}
                    </strong>
                    <span>complete</span>
                  </div>
                </div>
                <div>
                  <strong>
                    {todaysFocus.completed + todaysFocus.remaining > 0
                      ? `${todaysFocus.completed} of ${todaysFocus.completed + todaysFocus.remaining}`
                      : "Nothing due"}
                  </strong>
                  <span>
                    {todaysFocus.completed + todaysFocus.remaining > 0
                      ? "tasks completed today"
                      : "no tasks due today"}
                  </span>
                </div>
              </div>

              <div className="tc-focus-bar">
                <span
                  style={{
                    width: `${
                      todaysFocus.completed + todaysFocus.remaining > 0
                        ? Math.round(
                            (todaysFocus.completed /
                              (todaysFocus.completed + todaysFocus.remaining)) *
                              100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="tc-focus-footer">
                <span><CheckCircle2 size={14} /> {todaysFocus.completed} completed</span>
                <span><Clock3 size={14} /> {todaysFocus.remaining} remaining</span>
              </div>
              <Link href="/control/tasks" className="tc-focus-button" style={{ textDecoration: "none" }}>Open task manager <ArrowUpRight size={15} /></Link>
            </article>
          </section>

          <footer className="tc-footer">
            <span>© 2026 Tram Systems</span>
            <span>BRAND YOU BRAIN <i /> YOUR BUSINESS, IN SYNC.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
