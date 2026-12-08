"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SmilePlus } from "lucide-react";
import { IconPickerMenu } from "../../ui/icon-picker";
import { Avatar, Menu } from "../../ui/task-bits";
import listStyles from "../../ui/task-list.module.css";
import styles from "../../ui/ui.module.css";
import { updateProjectInline, type ProjectPatch } from "../inline-actions";

const STATUS_OPTIONS = [
  "planning",
  "not_started",
  "active",
  "on_hold",
  "at_risk",
  "completed",
  "cancelled",
  "archived",
];

const PRIORITY_OPTIONS = ["low", "medium", "high", "urgent"];

function statusBadgeClass(status: string): string {
  switch (status) {
    case "active":
      return `${styles.badge} ${styles.badgeGreen}`;
    case "planning":
      return `${styles.badge} ${styles.badgePurple}`;
    case "on_hold":
      return `${styles.badge} ${styles.badgeAmber}`;
    case "at_risk":
      return `${styles.badge} ${styles.badgeRed}`;
    default:
      return styles.badge;
  }
}

type MemberOption = { id: string; name: string };
type CompanyOption = { id: string; name: string };

/**
 * ClickUp-style project header: the title is click-to-edit, status
 * and priority are pill dropdowns, the manager is an avatar picker,
 * and the company + start/due dates edit in place. Every change goes
 * through updateProjectInline optimistically and reverts with an
 * inline error when the save fails.
 */
export default function ProjectHeader({
  projectId,
  initialName,
  initialIcon,
  initialStatus,
  initialPriority,
  initialManagerId,
  initialCompanyId,
  initialStartDate,
  initialDueDate,
  members,
  companies,
}: {
  projectId: string;
  initialName: string;
  initialIcon: string | null;
  initialStatus: string;
  initialPriority: string | null;
  initialManagerId: string | null;
  initialCompanyId: string | null;
  initialStartDate: string | null;
  initialDueDate: string | null;
  members: MemberOption[];
  companies: CompanyOption[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [icon, setIcon] = useState<string | null>(initialIcon);
  const [editingName, setEditingName] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const [priority, setPriority] = useState(initialPriority ?? "medium");
  const [managerId, setManagerId] = useState<string | null>(initialManagerId);
  const [companyId, setCompanyId] = useState<string | null>(initialCompanyId);
  const [startDate, setStartDate] = useState(initialStartDate ?? "");
  const [dueDate, setDueDate] = useState(initialDueDate ?? "");
  const [openMenu, setOpenMenu] = useState<
    "status" | "priority" | "manager" | "icon" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const manager = managerId
    ? (members.find((member) => member.id === managerId) ?? null)
    : null;

  async function save(patch: ProjectPatch, revert: () => void) {
    setError(null);
    const result = await updateProjectInline(projectId, patch);
    if (!result.ok) {
      revert();
      setError(result.error);
    } else {
      // Sync the server-rendered panels (progress, stats) with the
      // header's new values.
      router.refresh();
    }
  }

  function commitName() {
    setEditingName(false);
    const trimmed = name.trim();
    if (!trimmed || trimmed === initialName) {
      setName(initialName);
      return;
    }
    setName(trimmed);
    void save({ name: trimmed }, () => setName(initialName));
  }

  return (
    <header className={styles.header}>
      <div style={{ minWidth: 0 }}>
        <span style={{ position: "relative", display: "inline-flex", marginBottom: 6 }}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === "icon" ? null : "icon")}
            aria-haspopup="menu"
            aria-expanded={openMenu === "icon"}
            title={icon ? "Change project icon" : "Add a project icon"}
            aria-label={icon ? "Change project icon" : "Add a project icon"}
            style={{
              appearance: "none",
              display: "grid",
              placeItems: "center",
              width: 58,
              height: 58,
              border: "1px solid transparent",
              borderRadius: 13,
              background: "transparent",
              fontSize: 42,
              lineHeight: 1,
              cursor: "pointer",
            }}
          >
            {icon ?? <SmilePlus size={26} style={{ color: "#C9CDD4" }} />}
          </button>
          <Menu open={openMenu === "icon"} onClose={() => setOpenMenu(null)}>
            <IconPickerMenu
              value={icon}
              onPick={(next) => {
                const previous = icon;
                setIcon(next);
                setOpenMenu(null);
                void save({ icon: next }, () => setIcon(previous));
              }}
            />
          </Menu>
        </span>
        <p className={styles.kicker}>Brand You Brain / Delivery / Project</p>
        {editingName ? (
          <input
            className={styles.input}
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitName();
              }
              if (event.key === "Escape") {
                setName(initialName);
                setEditingName(false);
              }
            }}
            aria-label="Project name"
            style={{ fontSize: 22, fontWeight: 700, maxWidth: 520 }}
          />
        ) : (
          <h1
            className={styles.title}
            onClick={() => setEditingName(true)}
            title="Click to rename"
            style={{ cursor: "text" }}
          >
            {name}
          </h1>
        )}
        <div
          className={styles.linkRow}
          style={{ marginTop: 8, flexWrap: "wrap", rowGap: 8 }}
        >
          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              type="button"
              className={statusBadgeClass(status)}
              onClick={() =>
                setOpenMenu(openMenu === "status" ? null : "status")
              }
              aria-haspopup="menu"
              aria-expanded={openMenu === "status"}
              title="Change status"
            >
              {status} ▾
            </button>
            <Menu open={openMenu === "status"} onClose={() => setOpenMenu(null)}>
              <p className={listStyles.menuLabel}>Status</p>
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`${listStyles.menuItem} ${option === status ? listStyles.menuItemCurrent : ""}`}
                  onClick={() => {
                    const previous = status;
                    setStatus(option);
                    setOpenMenu(null);
                    void save({ status: option }, () => setStatus(previous));
                  }}
                >
                  {option}
                  {option === status && (
                    <span className={listStyles.menuCheck}>✓</span>
                  )}
                </button>
              ))}
            </Menu>
          </span>

          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              type="button"
              className={styles.badge}
              onClick={() =>
                setOpenMenu(openMenu === "priority" ? null : "priority")
              }
              aria-haspopup="menu"
              aria-expanded={openMenu === "priority"}
              title="Change priority"
            >
              ⚑ {priority} ▾
            </button>
            <Menu
              open={openMenu === "priority"}
              onClose={() => setOpenMenu(null)}
            >
              <p className={listStyles.menuLabel}>Priority</p>
              {PRIORITY_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`${listStyles.menuItem} ${option === priority ? listStyles.menuItemCurrent : ""}`}
                  onClick={() => {
                    const previous = priority;
                    setPriority(option);
                    setOpenMenu(null);
                    void save({ priority: option }, () =>
                      setPriority(previous)
                    );
                  }}
                >
                  ⚑ {option}
                  {option === priority && (
                    <span className={listStyles.menuCheck}>✓</span>
                  )}
                </button>
              ))}
            </Menu>
          </span>

          <span style={{ position: "relative", display: "inline-flex" }}>
            <button
              type="button"
              className={styles.badge}
              onClick={() =>
                setOpenMenu(openMenu === "manager" ? null : "manager")
              }
              aria-haspopup="menu"
              aria-expanded={openMenu === "manager"}
              title="Change manager"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {manager ? (
                <>
                  <Avatar userId={manager.id} name={manager.name} size={16} />
                  {manager.name}
                </>
              ) : (
                "No manager"
              )}{" "}
              ▾
            </button>
            <Menu
              open={openMenu === "manager"}
              onClose={() => setOpenMenu(null)}
            >
              <p className={listStyles.menuLabel}>Project manager</p>
              <button
                type="button"
                className={`${listStyles.menuItem} ${!managerId ? listStyles.menuItemCurrent : ""}`}
                onClick={() => {
                  const previous = managerId;
                  setManagerId(null);
                  setOpenMenu(null);
                  void save({ manager_id: null }, () =>
                    setManagerId(previous)
                  );
                }}
              >
                No manager
                {!managerId && <span className={listStyles.menuCheck}>✓</span>}
              </button>
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className={`${listStyles.menuItem} ${member.id === managerId ? listStyles.menuItemCurrent : ""}`}
                  onClick={() => {
                    const previous = managerId;
                    setManagerId(member.id);
                    setOpenMenu(null);
                    void save({ manager_id: member.id }, () =>
                      setManagerId(previous)
                    );
                  }}
                >
                  <Avatar userId={member.id} name={member.name} size={20} />
                  {member.name}
                  {member.id === managerId && (
                    <span className={listStyles.menuCheck}>✓</span>
                  )}
                </button>
              ))}
            </Menu>
          </span>

          <select
            className={styles.select}
            value={companyId ?? ""}
            onChange={(event) => {
              const previous = companyId;
              const next = event.target.value || null;
              setCompanyId(next);
              void save({ company_id: next }, () => setCompanyId(previous));
            }}
            aria-label="Client company"
            style={{ width: "auto", minHeight: 30, fontSize: 12 }}
          >
            <option value="">No client linked</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>

          <label
            className={styles.cellMuted}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            starts
            <input
              className={styles.input}
              type="date"
              value={startDate}
              onChange={(event) => {
                const previous = startDate;
                const next = event.target.value;
                setStartDate(next);
                void save({ start_date: next || null }, () =>
                  setStartDate(previous)
                );
              }}
              aria-label="Start date"
              style={{ width: "auto", minHeight: 30, fontSize: 12 }}
            />
          </label>
          <label
            className={styles.cellMuted}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            due
            <input
              className={styles.input}
              type="date"
              value={dueDate}
              onChange={(event) => {
                const previous = dueDate;
                const next = event.target.value;
                setDueDate(next);
                void save({ due_date: next || null }, () =>
                  setDueDate(previous)
                );
              }}
              aria-label="Due date"
              style={{ width: "auto", minHeight: 30, fontSize: 12 }}
            />
          </label>
        </div>
        {error && (
          <p style={{ color: "#B42318", fontSize: 12, marginTop: 8 }} role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={styles.headerActions}>
        <Link href="/control/projects" className={styles.btnGhost}>
          ← All projects
        </Link>
      </div>
    </header>
  );
}
