import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import type { Department } from "@/types/control/workspace";
import {
  createDepartment,
  deleteDepartment,
  updateDepartment,
} from "./actions";
import { Network } from "lucide-react";
import ui from "../../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

const ERROR_MESSAGES: Record<string, string> = {
  forbidden:
    "Only workspace owners, admins and managers can manage departments.",
  "name-required": "A department needs a name.",
  "name-taken": "A department with that name already exists in this workspace.",
  "not-found": "That department no longer exists.",
  "create-failed": "The department could not be created. Please try again.",
  "update-failed": "The department could not be saved. Please try again.",
  "delete-failed": "The department could not be deleted. Please try again.",
};

export default async function DepartmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const canManage =
    context.role === "owner" ||
    context.role === "admin" ||
    context.role === "manager";

  const { data: departmentRows, error: departmentsError } = await supabase
    .from("departments")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("name", { ascending: true })
    .limit(200);

  const departments = (departmentRows ?? []) as Department[];

  // Member counts per department (from workspace_members).
  const memberCount = new Map<string, number>();
  if (departments.length > 0) {
    const { data: memberRows } = await supabase
      .from("workspace_members")
      .select("department_id")
      .eq("workspace_id", context.workspace.id)
      .not("department_id", "is", null)
      .limit(1000);
    for (const row of memberRows ?? []) {
      const deptId = row.department_id as string;
      memberCount.set(deptId, (memberCount.get(deptId) ?? 0) + 1);
    }
  }

  const totalAssigned = [...memberCount.values()].reduce(
    (sum, count) => sum + count,
    0
  );

  return (
    <main className={ui.page}>
      <div className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Network size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Departments</h1>
        </div>
      </div>

      <p className={ui.summaryLine}>
        <strong>{departments.length}</strong> department
        {departments.length === 1 ? "" : "s"} in {context.workspace.name} ·{" "}
        <strong>{totalAssigned}</strong> people assigned. People keep their
        membership when a department is removed — only the label goes away.
      </p>

      {departmentsError && (
        <div className={ui.notice}>
          Departments arrive with the People &amp; Projects migration — run
          supabase/migrations/20261207007000_people_projects.sql in the
          Supabase SQL Editor, then reload this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          {ERROR_MESSAGES[params.error] ??
            "Something went wrong. Please try again."}
        </div>
      )}
      {params.saved && (
        <div className={ui.notice}>Saved — departments have been updated.</div>
      )}

      {!departmentsError && departments.length === 0 ? (
        <div className={ui.emptyPlain}>
          <p className={ui.emptyPlainTitle}>No departments yet</p>
          <p className={ui.emptyPlainText}>
            Create the first department below — Engineering, Design,
            Marketing — then assign people to it from their People profile.
          </p>
        </div>
      ) : (
        <div>
          {departments.map((department) => {
            const count = memberCount.get(department.id) ?? 0;
            return (
              <section key={department.id} className={ui.plainSection}>
                <div
                  className={ui.linkRow}
                  style={{ justifyContent: "space-between" }}
                >
                  <div>
                    <span className={ui.cellStrong} style={{ fontSize: 15 }}>
                      {department.name}
                    </span>{" "}
                    <span className={ui.badge}>
                      {count} member{count === 1 ? "" : "s"}
                    </span>
                    {department.description && (
                      <p className={ui.cardMeta} style={{ marginTop: 6 }}>
                        {department.description}
                      </p>
                    )}
                  </div>
                  {canManage && (
                    <form action={deleteDepartment}>
                      <input type="hidden" name="id" value={department.id} />
                      <button type="submit" className={ui.btnQuietDanger}>
                        Delete
                      </button>
                    </form>
                  )}
                </div>
                {canManage && (
                  <details style={{ marginTop: 14 }}>
                    <summary
                      className={ui.cellMuted}
                      style={{ cursor: "pointer" }}
                    >
                      Edit department
                    </summary>
                    <form
                      action={updateDepartment}
                      className={ui.form}
                      style={{ marginTop: 12 }}
                    >
                      <input type="hidden" name="id" value={department.id} />
                      <div className={ui.formRow}>
                        <label className={ui.field}>
                          <span className={ui.label}>Name *</span>
                          <input
                            className={ui.input}
                            name="name"
                            required
                            defaultValue={department.name}
                          />
                        </label>
                        <label className={ui.field}>
                          <span className={ui.label}>Description</span>
                          <input
                            className={ui.input}
                            name="description"
                            defaultValue={department.description ?? ""}
                          />
                        </label>
                      </div>
                      <div>
                        <button
                          type="submit"
                          className={`${ui.btnGhost} ${ui.btnSmall}`}
                        >
                          Save changes
                        </button>
                      </div>
                    </form>
                  </details>
                )}
              </section>
            );
          })}
        </div>
      )}

      {canManage && !departmentsError ? (
        <section className={ui.plainSection}>
          <h2 className={ui.plainSectionTitle}>Create a department</h2>
          <p className={ui.panelHint}>
            Departments group people for the directory and reporting. Names
            must be unique inside the workspace.
          </p>
          <form action={createDepartment} className={ui.form}>
            <div className={ui.formRow}>
              <label className={ui.field}>
                <span className={ui.label}>Name *</span>
                <input
                  className={ui.input}
                  name="name"
                  required
                  placeholder="Engineering"
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Description</span>
                <input
                  className={ui.input}
                  name="description"
                  placeholder="What this team owns"
                />
              </label>
            </div>
            <div>
              <button type="submit" className={ui.btnPrimary}>
                Create department
              </button>
            </div>
          </form>
        </section>
      ) : (
        !departmentsError && (
          <div className={ui.notice}>
            Departments are managed by the workspace owner, admins and
            managers.
          </div>
        )
      )}
    </main>
  );
}
