
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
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
  Package,
  Globe,
  Filter,
  BellRing,
  UsersRound,
} from "lucide-react";

export type DashboardStats = {
  activeLeads: number;
  openDeals: number;
  pipelineValue: number;
  pipelineCurrency: string;
  companies: number;
  activities: number;
};

const navigation: {
  label: string;
  items: {
    name: string;
    icon: typeof LayoutDashboard;
    active?: boolean;
    href?: string;
    badge?: string;
  }[];
}[] = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Overview", icon: LayoutDashboard, active: true, href: "/control/dashboard" },
      { name: "CRM & Contacts", icon: Users, href: "/control/crm/contacts" },
      { name: "Sales Pipeline", icon: TrendingUp, href: "/control/pipeline" },
      { name: "Follow-ups", icon: BellRing, href: "/control/follow-ups" },
      { name: "Projects", icon: FolderKanban, href: "/control/projects" },
      { name: "Tasks", icon: CheckCircle2, href: "/control/tasks" },
      { name: "Forms", icon: ClipboardList, href: "/control/forms" },
      { name: "Invoices", icon: Receipt, href: "/control/invoices" },
      { name: "Products", icon: Package, href: "/control/products" },
      { name: "Pages", icon: Globe, href: "/control/pages" },
      { name: "Funnels", icon: Filter, href: "/control/funnels" },
      { name: "Team", icon: UsersRound, href: "/control/team" },
    ],
  },
  {
    label: "GROWTH",
    items: [
      { name: "Conversations", icon: MessageSquare },
      { name: "Automation", icon: Zap },
      { name: "Marketing", icon: Sparkles },
      { name: "Analytics", icon: Activity },
    ],
  },
];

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
  workspaceName,
  userName,
  userRole,
  userInitials,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onClose: () => void;
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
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
          {navigation.map((group) => (
            <div className="tc-nav-group" key={group.label}>
              {!collapsed && <p className="tc-nav-label">{group.label}</p>}
              {group.items.map((item) => {
                const Icon = item.icon;
                const className = `tc-nav-item ${
                  item.active ? "tc-nav-active" : ""
                }`;
                const content = (
                  <>
                    <Icon size={18} strokeWidth={1.8} />
                    {!collapsed && <span>{item.name}</span>}
                    {!collapsed && item.badge && (
                      <small>{item.badge}</small>
                    )}
                  </>
                );
                return item.href ? (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={className}
                    title={collapsed ? item.name : undefined}
                    style={{ textDecoration: "none" }}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    key={item.name}
                    className={className}
                    title={collapsed ? item.name : undefined}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="tc-sidebar-bottom">
          <button className="tc-nav-item">
            <Settings2 size={18} />
            {!collapsed && <span>Settings</span>}
          </button>
          <button className="tc-nav-item">
            <CircleHelp size={18} />
            {!collapsed && <span>Help center</span>}
          </button>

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
};

export default function ControlDashboard({
  workspaceName,
  userName,
  userRole,
  stats,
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
            <button className="tc-search">
              <Search size={16} />
              <span>Search anything...</span>
              <kbd><Command size={11} /> K</kbd>
            </button>
            <button className="tc-icon-button tc-notification" aria-label="Notifications">
              <Bell size={18} />
              <i />
            </button>
            <div className="tc-top-avatar">{userInitials}</div>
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
