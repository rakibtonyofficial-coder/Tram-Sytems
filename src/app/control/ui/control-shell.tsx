"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Command,
  Filter,
  FolderKanban,
  Globe,
  LayoutDashboard,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Package,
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

const navigation = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Overview", icon: LayoutDashboard, href: "/control/dashboard" },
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

function isActive(pathname: string, href: string) {
  if (href === "/control/crm/contacts") {
    return pathname.startsWith("/control/crm");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function ControlShell({
  workspaceName,
  userName,
  userRole,
  userInitials,
  section,
  children,
}: {
  workspaceName: string;
  userName: string;
  userRole: string;
  userInitials: string;
  section: string;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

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
          <div className="tc-brand-mark">
            <span />
            <span />
            <span />
          </div>
          {!collapsed && (
            <div className="tc-brand-copy">
              <strong>
                tram<span>.</span>
              </strong>
              <small>CONTROL CENTER</small>
            </div>
          )}
          <button
            className="tc-mobile-close"
            onClick={() => setMobileOpen(false)}
          >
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
                const active =
                  "href" in item && item.href
                    ? isActive(pathname, item.href)
                    : false;
                const className = `tc-nav-item ${active ? "tc-nav-active" : ""}`;
                const content = (
                  <>
                    <Icon size={18} strokeWidth={1.8} />
                    {!collapsed && <span>{item.name}</span>}
                  </>
                );
                return "href" in item && item.href ? (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={className}
                    title={collapsed ? item.name : undefined}
                    style={{ textDecoration: "none" }}
                    onClick={() => setMobileOpen(false)}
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
            <button className="tc-search">
              <Search size={16} />
              <span>Search anything...</span>
              <kbd>
                <Command size={11} /> K
              </kbd>
            </button>
            <button
              className="tc-icon-button tc-notification"
              aria-label="Notifications"
            >
              <Bell size={18} />
              <i />
            </button>
            <div className="tc-top-avatar">{userInitials}</div>
          </div>
        </header>

        <div className="tc-content">{children}</div>
      </main>
    </div>
  );
}
