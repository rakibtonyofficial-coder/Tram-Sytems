"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  BellRing,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Megaphone,
  MoreHorizontal,
  Plus,
  Receipt,
  Search,
  Settings2,
  TrendingUp,
  Users,
  UserPlus,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import {
  signOutAction,
  switchWorkspaceAction,
} from "@/app/control/ui/account-actions";

type IconType = typeof LayoutDashboard;

type NavChild = {
  name: string;
  href?: string;
  soon?: boolean;
};

type NavEntry = {
  name: string;
  icon: IconType;
  href?: string;
  soon?: boolean;
  children?: NavChild[];
};

// Unified workspace navigation. Implemented modules link to their existing
// routes; planned modules remain visibly disabled until their functionality ships.
const navigation: NavEntry[] = [
  { name: "Home", icon: LayoutDashboard, href: "/control/dashboard" },
  { name: "Customers", icon: Users, children: [
    { name: "Contacts", href: "/control/crm/contacts" },
    { name: "Companies", href: "/control/crm/companies" },
    { name: "Leads", href: "/control/crm/leads" },
    { name: "Segments", href: "/control/crm/segments" },
    { name: "Conversations inbox", soon: true },
    { name: "Customer support", soon: true },
  ]},
  { name: "Sales", icon: TrendingUp, children: [
    { name: "Opportunities", href: "/control/sales/opportunities" },
    { name: "Pipeline board", href: "/control/pipeline" },
    { name: "Pipelines", href: "/control/sales/pipelines" },
    { name: "Proposals", href: "/control/sales/proposals" },
    { name: "Forecasting", href: "/control/sales/forecasting" },
    { name: "Activities & follow-ups", href: "/control/follow-ups" },
    { name: "Quotes & e-signatures", soon: true },
  ]},
  { name: "Work management", icon: FolderKanban, children: [
    { name: "Projects", href: "/control/projects" },
    { name: "My tasks", href: "/control/tasks" },
    { name: "Team tasks", href: "/control/tasks/team" },
    { name: "Task board", href: "/control/tasks/board" },
    { name: "Calendar", href: "/control/tasks/calendar" },
    { name: "Milestones", href: "/control/projects/milestones" },
    { name: "Project templates", href: "/control/projects/templates" },
    { name: "Time tracking", href: "/control/projects/time" },
    { name: "Knowledge base", soon: true },
  ]},
  { name: "Marketing & web", icon: Megaphone, children: [
    { name: "Websites hub", href: "/control/websites" },
    { name: "Pages", href: "/control/pages" },
    { name: "Funnels", href: "/control/funnels" },
    { name: "Forms", href: "/control/forms" },
    { name: "Campaigns", soon: true },
    { name: "Email & SMS marketing", soon: true },
    { name: "Social planner", soon: true },
    { name: "Booking calendars", soon: true },
    { name: "Memberships & courses", soon: true },
  ]},
  { name: "Automation", icon: Zap, children: [
    { name: "Automation overview", href: "/control/automation" },
    { name: "Workflows", href: "/control/automation/workflows" },
    { name: "Workflow templates", href: "/control/automation/templates" },
    { name: "Execution logs", href: "/control/automation/logs" },
    { name: "AI agents", soon: true },
    { name: "App integrations", soon: true },
  ]},
  { name: "Finance", icon: Receipt, children: [
    { name: "Finance overview", href: "/control/finance" },
    { name: "Invoices", href: "/control/invoices" },
    { name: "Payments", href: "/control/finance/payments" },
    { name: "Expenses", href: "/control/finance/expenses" },
    { name: "Recurring billing", href: "/control/finance/recurring" },
    { name: "Financial reports", href: "/control/finance/reports" },
    { name: "Subscriptions", soon: true },
    { name: "Payroll", soon: true },
  ]},
  { name: "Analytics", icon: Activity, children: [
    { name: "Analytics overview", href: "/control/analytics" },
    { name: "Custom reports", href: "/control/analytics/reports" },
    { name: "Scheduled reports", href: "/control/analytics/scheduled" },
    { name: "Attribution & ROI", soon: true },
  ]},
  { name: "Team & workspace", icon: UsersRound, children: [
    { name: "Team members", href: "/control/team" },
    { name: "People directory", href: "/control/team/people" },
    { name: "Departments", href: "/control/team/departments" },
    { name: "Roles & permissions", soon: true },
    { name: "Client portal", soon: true },
    { name: "White-label workspace", soon: true },
    { name: "Settings", href: "/control/settings" },
  ]},
];

const createItems: { name: string; href: string; icon: IconType }[] = [
  { name: "Contact", href: "/control/crm/contacts", icon: Users },
  { name: "Lead", href: "/control/crm/leads", icon: UserPlus },
  { name: "Company", href: "/control/crm/companies", icon: BriefcaseBusiness },
  { name: "Deal", href: "/control/pipeline", icon: TrendingUp },
  { name: "Project", href: "/control/projects", icon: FolderKanban },
  { name: "Task", href: "/control/tasks", icon: CheckCircle2 },
  { name: "Follow-up", href: "/control/follow-ups", icon: BellRing },
  { name: "Invoice", href: "/control/invoices", icon: Receipt },
  { name: "Form", href: "/control/forms", icon: ClipboardList },
  { name: "Page", href: "/control/pages", icon: Globe },
  { name: "Funnel", href: "/control/funnels", icon: TrendingUp },
];

export type ShellWorkspace = {
  id: string;
  name: string;
  role: string;
};

function isChildActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function groupsContaining(pathname: string) {
  return navigation
    .filter((entry) =>
      entry.children?.some(
        (child) => child.href && isChildActive(pathname, child.href),
      ),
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
  background: "linear-gradient(145deg, #FFFFFF, #F1EEEA)",
  border: "1px solid var(--tc-border-bright)",
  borderRadius: 12,
  boxShadow: "0 18px 50px rgba(45,35,28,.12)",
  padding: 6,
  zIndex: 60,
};

const menuLabelStyle: React.CSSProperties = {
  color: "#756D68",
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

export default function ControlShell({
  workspaceName,
  userName,
  userRole,
  userInitials,
  section,
  children,
  notificationCount = 0,
  userEmail = null,
  workspaces,
  activeWorkspaceId,
}: {
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
  section: string;
  children: React.ReactNode;
  notificationCount?: number;
  userEmail?: string | null;
  workspaces?: ShellWorkspace[];
  activeWorkspaceId?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const [openGroups, setOpenGroups] = useState<string[]>(() =>
    groupsContaining(pathname),
  );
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

  // Keep the group containing the current route expanded, and close the
  // topbar menus whenever the route changes (render-time state reset).
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setCreateOpen(false);
    setProfileOpen(false);
    setOpenGroups((previous) => {
      const containing = groupsContaining(pathname);
      const missing = containing.filter((name) => !previous.includes(name));
      return missing.length ? [...previous, ...missing] : previous;
    });
  }

  function toggleGroup(name: string) {
    if (collapsed) {
      setCollapsed(false);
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
    <div className="tc-app">
      {mobileOpen && (
        <button
          aria-label="Close navigation overlay"
          onClick={() => setMobileOpen(false)}
          className="tc-overlay"
        />
      )}

      <aside
        className={`tc-sidebar ${collapsed ? "tc-sidebar-collapsed" : ""} ${
          mobileOpen ? "tc-sidebar-mobile-open" : ""
        }`}
      >
        <div className="tc-brand">
          <div className="tc-brand-mark" aria-label="Brand You logo">B</div>
          {!collapsed && (
            <div className="tc-brand-copy">
              <strong>
                Brand <span>You</span>
              </strong>
              <small>BUSINESS OS</small>
            </div>
          )}
          <button
            className="tc-mobile-close"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <button type="button" className="tc-workspace" onClick={() => { setCreateOpen(false); setProfileOpen(true); }}>
          <div className="tc-workspace-icon">B</div>
          {!collapsed && (
            <>
              <div className="tc-workspace-copy">
                <strong>{workspaceName}</strong>
                <span>Workspace</span>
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
                              isChildActive(pathname, child.href)
                                ? "tc-nav-active"
                                : ""
                            }`}
                            style={{
                              textDecoration: "none",
                              paddingLeft: 42,
                              height: 38,
                            }}
                            onClick={() => setMobileOpen(false)}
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
                            <small>Coming soon</small>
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

              const active = isChildActive(pathname, entry.href);
              return (
                <Link
                  key={entry.name}
                  href={entry.href}
                  className={`tc-nav-item ${active ? "tc-nav-active" : ""}`}
                  title={collapsed ? entry.name : undefined}
                  style={{ textDecoration: "none" }}
                  onClick={() => setMobileOpen(false)}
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
              <strong>{section}</strong>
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
                    background: "#C93435",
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
                              <Check size={15} style={{ color: "#C93435" }} />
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
                      <Check size={15} style={{ color: "#C93435" }} />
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

        <div className="tc-content">{children}</div>
      </main>

      <nav className="tc-mobile-dock" aria-label="Quick navigation">
        <Link href="/control/dashboard" className={isChildActive(pathname, "/control/dashboard") ? "active" : ""} onClick={() => setMobileOpen(false)}>
          <LayoutDashboard size={19} /><span>Home</span>
        </Link>
        <Link href="/control/crm/contacts" className={pathname.startsWith("/control/crm/") ? "active" : ""} onClick={() => setMobileOpen(false)}>
          <Users size={19} /><span>CRM</span>
        </Link>
        <Link href="/control/sales/opportunities" className={pathname.startsWith("/control/sales/") || isChildActive(pathname, "/control/pipeline") || isChildActive(pathname, "/control/follow-ups") ? "active" : ""} onClick={() => setMobileOpen(false)}>
          <TrendingUp size={19} /><span>Sales</span>
        </Link>
        <Link href="/control/projects" className={pathname.startsWith("/control/projects") || pathname.startsWith("/control/tasks") ? "active" : ""} onClick={() => setMobileOpen(false)}>
          <FolderKanban size={19} /><span>Work</span>
        </Link>
        <button type="button" onClick={() => setMobileOpen(true)} aria-label="Open all modules">
          <Menu size={19} /><span>More</span>
        </button>
      </nav>
    </div>
  );
}
