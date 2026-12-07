# Tram Control — Repository Alignment Audit

**Audit date:** 8 December 2026  
**Repository:** `rakibtonyofficial-coder/Tram-Sytems`  
**Reviewed ref:** `main`  
**Purpose:** Align the current implementation with the Tram Control product vision and advanced page specification without rebuilding working systems.

## Executive summary

The repository is already a substantial Business OS foundation, not a blank CRM starter. The recursive Git tree contains 411 tracked files. The application includes authentication, workspace onboarding, CRM, sales, project/task management, websites and lead capture, workflow automation, finance, analytics, team management, search, and notifications.

The correct strategy is to **stabilize, connect, and complete the existing modules**. Do not restart the app or replace the existing Supabase architecture. AI remains deferred until the conventional platform workflows are reliable, as required by the advanced specification.

## 1. Technology and architecture observed

- Next.js 16.5 App Router, React 19.3, TypeScript, Tailwind CSS 4.
- Supabase Auth and PostgreSQL through `@supabase/ssr` and `@supabase/supabase-js`.
- Server Components and Server Actions for authenticated data operations.
- Framer Motion, GSAP, Lenis, and Lucide icons are installed.
- Workspace context is resolved server-side in `src/lib/control/workspace.ts`.
- Session refresh is handled by `src/proxy.ts` and `src/lib/supabase/proxy.ts`.
- Workspace data queries generally filter by `workspace_id`; the SQL migrations use RLS policies and composite workspace-aware foreign keys in core entities.

## 2. Implemented module inventory

| Module | Evidence in repository | Assessment |
|---|---|---|
| Public website | `src/app/home-client.tsx` | Built |
| Authentication | `src/app/control/login`, `src/app/auth/callback` | Built |
| Workspace onboarding and switching | `onboarding`, `setup`, workspace context and account actions | Built |
| CRM | Contacts, companies, leads, segments and detail pages | Substantial implementation |
| Sales | Opportunities, pipelines, proposals, products and forecasting | Substantial implementation |
| Projects | Project detail, templates, milestones, docs and time tracking | Substantial implementation |
| Tasks | My tasks, team tasks, board, calendar, subtasks, dependencies and time entries | Substantial implementation |
| Websites / pages | Page builder, sections, templates, public page routes | Built foundation |
| Funnels | Funnel builder and public funnel route | Built foundation |
| Forms | Form builder, public forms and submission capture | Built foundation |
| Automation | Workflow builder, templates, execution logs and server-side engine | Built foundation; production scheduling/trigger coverage must be verified |
| Finance | Products, invoices, payments, expenses, recurring invoices and reports | Substantial implementation |
| Analytics | Overview, saved/custom reports and report schedules | Built foundation |
| Team | Members, invitations, people and departments | Built foundation |
| Global utilities | Search, notifications, create menu, workspace switcher | Present |
| Conversations / unified inbox | No implementation found in the route tree | Not built |
| Campaigns / social publishing | Navigation placeholders only; no campaign/social module routes found | Not built |
| Booking / calendar scheduling | No booking module found | Not built |
| Client portal | Navigation placeholder only | Not built |
| Integrations marketplace | Navigation placeholder only | Not built |
| AI command center | Not implemented | Intentionally deferred |

“Substantial implementation” means code and database operations exist; it does not certify every workflow has been tested end-to-end against the live Supabase project.

## 3. Important architecture findings

### A. Agency → sub-account model is only partially operational

The migration `20261206233000_agency_layer.sql` creates `agencies`, `agency_members`, `workspaces.agency_id`, and `workspaces.is_agency_home`.

However:
- The one-time Tram agency creation and agency-home attachment SQL is commented out.
- No agency onboarding, agency dashboard, or sub-account creation interface was found in the route tree.
- The migration explicitly grants agency members cross-agency visibility of workspace rows only. Existing CRM and other business-table RLS policies still require workspace membership.
- Therefore, agency staff cannot be assumed to have cross-client access to CRM, project, task, or finance records. Do not build roll-up reporting or support impersonation on that assumption.

**Required design:** define explicit agency-level read/support permissions and audited client-workspace access. Keep client users restricted to their own workspace. Avoid broad RLS bypasses or trusting a client-supplied workspace ID.

### B. Database migrations are not a complete fresh-install sequence

The committed migrations begin with CRM and agency features that reference existing workspace foundation objects such as:
- `workspaces`
- `profiles`
- `workspace_members`
- `has_workspace_role(...)`
- `create_workspace(...)`

A migration creating the initial workspace/auth foundation was not present in the 17-file `supabase/migrations` directory at the reviewed ref. These objects may already exist in the live Supabase project from manual setup, but the repository alone does not currently document a reproducible clean database bootstrap.

**Required action:** export/document the exact live foundation schema and policies, then add a safe baseline or setup guide. First compare against the live database; do not blindly re-run or replace existing production schema.

### C. Two app-shell implementations exist

The dashboard route uses `src/app/control/dashboard/dashboard-client.tsx`, which contains its own navigation and shell. Other modules use `src/app/control/ui/shell-layout.tsx` and `control-shell.tsx`.

This creates duplicated navigation and account UI. Consolidate onto one shared shell after verifying the dashboard's unique widgets and responsive states. Preserve the current working dashboard behaviour.

### D. Brand identity has not been fully applied

The code still includes:
- “Brand You Brain” in login, settings, websites, forms, funnels, comments and other module copy.
- Onboarding URL text `tramcontrol.com/`.
- Default Next.js metadata (`Create Next App`).
- Red/pink accent values in portions of the CSS and module UI, despite the governing purple/obsidian design direction.

Use **Tram Systems** for the company and **Tram Control** for the product. Standardize tokens around the approved dark obsidian / premium purple palette. Do not do a blind global string replacement where the words are part of historical comments or unrelated content.

### E. Product documentation is out of sync

- `TRAM-CONTROL-PRODUCT-VISION.md` declares itself the governing product document.
- `TRAM-CONTROL-ADVANCED-SPEC.md` explicitly postpones AI until the core platform is functional.
- `TRAM-CONTROL-MASTER-PLAN.md` contains older status statements saying the CRM and dashboard are largely unwired; those statements no longer match the current codebase.

Use the Product Vision and Advanced Spec as the current product direction. Update the older Master Plan's implementation status after the repository and live database are verified. Reconcile the agency/sub-account architecture with the governing vision before building the agency console.

### F. Engineering and maintenance gaps

- `package.json` has dev/build/start/lint scripts, but no dedicated test or type-check script.
- No automated test suite or GitHub Actions workflow was found in the tracked file tree.
- `src/app/control/login/actions.ts.backup` is committed and should be reviewed; remove it only after confirming it is not needed.
- A production build and type-check have **not** been run as part of this remote repository audit.
- Public `SECURITY DEFINER` functions for forms, pages, funnels, invoices and proposals should receive a focused security review, including validation, rate limiting/abuse controls, and safe public data exposure.

## 4. Recommended work order

### Stage 0 — Safety and baseline
1. Create a verified backup / checkpoint and work on a feature branch.
2. Compare the committed migrations with the live Supabase schema and migration history.
3. Add the missing documented foundation setup so a clean environment can be reproduced.
4. Add reliable type-check/build checks and basic smoke tests.

### Stage 1 — Complete the existing core
1. Standardize Tram Systems / Tram Control identity and purple design tokens.
2. Consolidate the dashboard and module shells.
3. Verify CRM contact/company/lead/segment CRUD, ownership, imports/exports and record timelines.
4. Verify sales pipelines, stage changes, deal history, proposals and forecasting.
5. Connect the lifecycle: lead → contact/company → deal → won client → project → tasks → invoice → payment.
6. Verify all core actions create truthful activity records and never show success before the database write succeeds.

### Stage 2 — Agency and client accounts
1. Complete agency creation and agency-home setup.
2. Add sub-account creation and a safe agency account switcher.
3. Implement explicit agency read/support permissions with audit trails.
4. Verify client users only see the intended portal and records.

### Stage 3 — Operational growth modules
1. Finish website/funnel/form publishing and lead attribution.
2. Verify automation triggers, scheduled execution, retries and idempotency in a real worker/scheduler.
3. Build unified conversations and campaign/social workflows.
4. Add booking/calendar functionality and integrations only when provider credentials and permissions are configured.

### Stage 4 — Client experience, platform and AI
1. Client portal, approvals and reporting.
2. SaaS plans, usage limits, subscription billing and white-label/domain controls.
3. AI command center only after the underlying records, permissions and actions are reliable.

## 5. Non-negotiable implementation rules

- Preserve working authentication, workspace context, RLS and existing module functionality.
- Every tenant-owned record must remain workspace-scoped and protected by RLS.
- Never trust a workspace ID or role supplied by the browser without server-side membership verification.
- Never claim an action succeeded until the database/provider confirms it.
- Never show fake metrics, sample records or buttons that do nothing.
- External integrations must clearly show “not connected” until credentials and provider authorization are configured.
- Read the installed Next.js 16.5 documentation under `node_modules/next/dist/docs/` before changing framework APIs, as required by `AGENTS.md`.
- After each contained change, run type-check, lint, production build and the relevant end-to-end smoke checks before merging.

## Audit boundary

This review used the GitHub repository tree, product documents, selected route/server-action files, Supabase client/workspace code and all major SQL migrations on `main`. It did not connect to the live Supabase project, inspect production environment variables, run the application, execute SQL, or validate deployed behaviour. Findings about live schema state and end-to-end functionality must be confirmed in the actual environment before any production migration.
