"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  BellRing,
  Blocks,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ClipboardList,
  FolderKanban,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Receipt,
  Search,
  Settings2,
  Sparkles,
  TrendingUp,
  Users,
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
};

type NavEntry = {
  name: string;
  icon: IconType;
  href?: string;
  soon?: boolean;
  children?: NavChild[];
};

// Module navigation per the advanced spec (Part 1). Entries without an
// href and without children are modules that do not exist yet — they
// render as disabled "Soon" placeholders, never as fake links.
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

  // Header click: navigate to the section's first page AND open the
  // group in the same click (the chevron alone toggles without
  // navigating — see toggleGroup).
  function openGroup(name: string) {
    if (collapsed) {
      setCollapsed(false);
    }
    setOpenGroups((previous) =>
      previous.includes(name) ? previous : [...previous, name],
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

        <button type="button" className="tc-workspace" ref={profileAnchorRef} aria-expanded={profileOpen} onClick={() => { setCreateOpen(false); setProfileOpen(!profileOpen); }}>
          <div className="tc-workspace-icon">B</div>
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
                  <div
                    key={entry.name}
                    className={entry.children.some(
                      (child) => child.href && isChildActive(pathname, child.href),
                    ) ? "tc-nav-group-active" : undefined}
                  >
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
                            onClick={() => {
                              openGroup(entry.name);
                              setMobileOpen(false);
                            }}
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
                              isChildActive(pathname, child.href)
                                ? "tc-nav-active"
                                : ""
                            }`}
                            style={{
                              textDecoration: "none",
                              paddingLeft: 38,
                              height: 34,
                            }}
                            onClick={() => setMobileOpen(false)}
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
    </div>
  );
}
