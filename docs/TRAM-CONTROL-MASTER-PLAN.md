# TRAM CONTROL — Master Plan
## A next level CRM: GoHighLevel + ClickUp, built and owned by Tram Systems

Created: 6 Dec 2026
Status: PLAN — no build started from this document yet
Repo: github.com/rakibtonyofficial-coder/Tram-Sytems
Working name in code: Tram Control (routes already live under /control)

---

## 1. The idea in one line

One platform that does three jobs at once:

1. **Runs the agency** — Tram Systems manages its own leads, clients, projects, tasks, content and money inside it.
2. **Gets sold to clients** — every client gets their own sub account (CRM, pipeline, projects, marketing, website leads) under the Tram agency account.
3. **Replaces two subscriptions** — it covers what GoHighLevel does (CRM, pipelines, funnels, email marketing, booking, automation) AND what ClickUp does (projects, tasks, docs, workload), in one login. That combination is the "next level" claim: GHL has weak project management, ClickUp has no CRM or marketing. Nobody serious combines both. We do.

Positioning rule (locked 6 Dec 2026): CODE FIRST. We do not resell GoHighLevel. We build our own software and sell that. This product IS that offer, productised.

---

## 2. What already exists (verified in the repo, 6 Dec 2026)

Do not rebuild these. Build on them.

| Piece | State |
|---|---|
| Next.js 16.5 + React 19 + TypeScript + Tailwind 4 app | Live, production build passes |
| Public marketing website (homepage) | Live, static |
| Auth: login, auth callback, session proxy | Live |
| Workspace system: create workspace, onboarding, setup | Live |
| Roles: owner, admin, manager, member, client | Live in types + RLS |
| Supabase foundation: workspaces, profiles, workspace_members, has_workspace_role() | Live (earlier migration) |
| CRM foundation migration (written, needs to be run on Supabase) | companies, contacts, pipelines, pipeline_stages, deals, activities — all with workspace_id, RLS by role, indexes, updated_at triggers, default Sales Pipeline seeded (New Lead, Qualified, Proposal, Negotiation, Won, Lost) |
| Dashboard UI shell | Built as a visual shell: sidebar nav already shows CRM & Contacts, Sales Pipeline, Projects, Tasks, Marketing. BUT the numbers on it (badges, metrics, activity) are hard coded display values, not real data yet |
| Client Command Center (separate earlier prototype) | Systems Leak Audit, client portal, Organic Growth Center — proven concepts to absorb into this product later, not part of this repo yet |

**Gap in one sentence:** the database foundation for a CRM exists and the dashboard looks like a product, but no module is actually wired to real data yet, and there is no agency → client hierarchy, no projects/tasks tables, and nothing for marketing, websites, automation or billing.

---

## 3. The core architecture decision: Agency → Sub-account

GoHighLevel's whole business model rests on one structure, and we copy the structure (not their code):

```
TRAM SYSTEMS (Agency account — only Tram team sees this level)
│
├── Agency dashboard: all clients, all revenue, all team workload
├── Tram's own workspace (we run our own agency in here, dogfood the product)
│
├── Client A sub-account (their CRM, their pipeline, their projects)
├── Client B sub-account
└── Client C sub-account ...
```

How this maps onto what we already have:

- Today's `workspaces` table becomes the **sub-account**. Every existing table already carries `workspace_id`, so the CRM foundation already fits this model with zero rework.
- We add ONE new layer above it: an `agency` concept. In practice: a flag/table marking which workspace is the agency master workspace, plus a `parent_agency_id` on client workspaces, so the agency level can list, open, support and bill every sub-account.
- Roles stay as they are. Agency staff get cross-workspace access through the agency layer; client users only ever see their own workspace (RLS already enforces workspace isolation; the client role is already excluded from internal CRM data in the foundation migration).
- Each sub-account can later get: its own branding (logo, colour), its own custom domain, its own users, its own plan and limits.

**This decision must be confirmed before Phase 1 data work, because adding the agency layer later is painful. Adding it now is one migration.**

---

## 4. Tech stack (already chosen by the existing code — keep it)

| Layer | Choice | Why |
|---|---|---|
| App | Next.js 16.5 (App Router, Cache Components), React 19, TypeScript | Already live |
| Styling/animation | Tailwind 4, GSAP, Framer Motion, Lenis | Already in the project |
| Database + Auth + Storage + Realtime | Supabase (Postgres, RLS, Auth, Storage, Edge Functions) | Already live; RLS gives multi-tenant safety |
| Payments | Stripe (client billing + our SaaS subscriptions) | Industry standard for US clients |
| Transactional + campaign email | Resend or Amazon SES (decision needed, see §11) | Deliverability; GHL uses LC Email (SES based) too |
| SMS / WhatsApp | Twilio or WhatsApp Business API provider (Phase 3 decision) | Per-client cost pass-through like GHL's wallet model |
| Social | Meta APIs (Facebook + Instagram) for inbox + social planner | Tram already works in Meta daily |
| Calendar sync | Google Calendar API | Booking module |
| Hosting | Vercel (app) + Supabase (data) | Matches current setup |
| Background jobs | Supabase Edge Functions + pg_cron / a queue table | Automations, campaign sending, reminders |

Rule for every module: **workspace_id on every table, RLS on every table, no exceptions.** That is what makes one codebase safely serve many clients.

---

## 5. Module map — everything, in detail

### MODULE A — Command Dashboard (agency + sub-account home)
The home screen that already exists as a shell. Wire it to real data.
- Agency view: total revenue (MRR from clients), active leads across agency, open deals value, projects at risk, team tasks overdue, new signups
- Sub-account view: revenue, active leads, pipeline value, tasks due today, upcoming bookings, recent activity
- Live activity feed (from the existing `activities` table + a new unified events stream)
- Quick actions: add contact, add deal, create task, create project
- Data: aggregates over contacts, deals, projects, tasks, invoices. No new core tables.

### MODULE B — CRM: Contacts & Companies (GHL Contacts)
Foundation tables already written: `contacts`, `companies`.
- Contact list with search, filters (lifecycle stage, source, assignee, tags), saved views, bulk actions
- Contact profile: full activity timeline (calls, emails, notes, deals, tasks, bookings), custom fields, tags
- Companies with linked contacts and deals
- Import/export CSV, duplicate detection by email/phone
- Lead capture feeds in from: website forms (Module I), funnels, manual add, CSV import, API/webhook in
- New tables: `tags`, `contact_tags`, `custom_field_definitions` (contacts already have a custom_fields JSONB column to build on)

### MODULE C — Pipelines & Deals (GHL Opportunities)
Foundation tables already written: `pipelines`, `pipeline_stages`, `deals`.
- Kanban board, drag and drop between stages, stage probability and forecast value
- Multiple pipelines (Sales, Onboarding, Fulfilment, Renewals — each client can have their own)
- Deal card: value, contact, company, expected close date, assignee, activity timeline, tasks attached to a deal
- Won/lost reporting, pipeline reports per user and per pipeline
- Automation hooks: stage change can fire a workflow (Module K)

### MODULE D — Projects & Tasks (the ClickUp killer — GHL does NOT have this)
This is our differentiator. Build it properly, not as a to-do list.
- Structure: Workspace → Projects → Lists/Sections → Tasks → Subtasks, plus checklists inside tasks
- Views per project: Board (Kanban by status), List, Calendar, Timeline (Gantt-lite: start/due + dependencies), Workload (who is overloaded)
- Task fields: status (custom per project), priority, assignees (multiple), due + start dates, time estimate, tags, custom fields, attachments, comments with @mentions, activity history
- Dependencies: task B blocked by task A (Timeline view shows it)
- Recurring tasks, task templates, project templates (e.g. "New Client Onboarding", "Website Build", "30-Day Growth Sprint" — Tram's own delivery playbooks become templates, and templates become sellable snapshots)
- My Work: one screen per user across all projects — today, overdue, upcoming
- Time tracking: simple start/stop timer per task + manual entries → feeds project profitability and client reports
- Client visibility: a client-role user sees only their project's progress (this replaces the old Client Command Center project tracker and absorbs it)
- New tables: `projects`, `project_lists`, `tasks`, `subtasks` (or tasks with parent_id), `task_dependencies`, `task_comments`, `task_attachments`, `time_entries`, `project_templates`
- Later (Phase 5+): Docs (ClickUp Docs style pages attached to projects), Goals/OKR-lite per workspace

### MODULE E — Calendar & Booking (GHL Calendars)
- Personal + team calendars, one calendar view over tasks, bookings, activities and deals' close dates
- Booking calendars: public booking page per service/user (like Calendly inside the CRM), availability rules, buffers, reminders
- Google Calendar two-way sync
- Booking creates/updates a contact + activity + optional deal automatically
- New tables: `calendars`, `availability_rules`, `bookings`

### MODULE F — Conversations: Unified Inbox (GHL Conversations)
- One inbox per sub-account: email, website live-chat widget, Facebook Messenger, Instagram DMs; WhatsApp and SMS added with the provider in Phase 3
- Every conversation is tied to a contact; full history on the contact profile
- Assign conversations to team members, internal notes, saved replies, unread/team views
- New tables: `conversations`, `messages`, `channel_connections` (encrypted tokens)

### MODULE G — Marketing: Email + Social (GHL Email Marketing + Social Planner)
- Email campaigns: list/segment builder from CRM filters and tags, template builder (block editor, start simple), scheduling, open/click/bounce stats, unsubscribe handling
- Email templates + snippets library per workspace
- Social planner: compose once, schedule to Facebook + Instagram (Meta API), content calendar view, client approval flow (absorb the Organic Growth Center approval pipeline from the Client Command Center prototype — one tap client approve)
- Campaign results flow into Reports (Module L) and the contact timeline
- New tables: `email_campaigns`, `email_templates`, `campaign_recipients` (send log), `social_accounts`, `social_posts`

### MODULE H — Websites & Funnels (GHL Sites)
Scope honestly: a full drag-and-drop website builder is the single biggest build in GHL. We do it in two steps.
- Step 1 (Phase 2): **Landing pages + funnels from premium templates.** A page is a stack of pre-built, brandable sections (hero, proof, offer, form, FAQ, booking). Funnel = pages in steps with a form/checkout, conversion stats per step. Custom domain per sub-account. This covers 90% of what clients actually use GHL sites for: lead pages and funnels.
- Step 2 (Phase 4): visual editor for those sections (reorder, edit text/media, theme controls), then a simple multi-page website mode (home, about, services, contact) on the same system.
- Every form on every page feeds the CRM (Module B) and can fire workflows (Module K)
- New tables: `sites`, `site_pages`, `funnels`, `funnel_steps`, `form_submissions` (forms also standalone, Module I)

### MODULE I — Forms & Surveys (GHL Forms)
- Drag fields form builder, embed anywhere or host on a page, conditional thank-you / redirect
- Submissions → contact create/update, tags, pipeline stage, notification, workflow trigger
- New tables: `forms`, `form_submissions` (shared with Module H)

### MODULE J — Invoicing & Payments (GHL Payments)
- Products/services catalogue per workspace, invoices, payment links, Stripe checkout
- Invoice status on the deal and contact timeline; overdue reminders via workflow
- Agency level: this same system bills OUR clients for services AND (Phase 5) for the SaaS itself
- New tables: `products`, `invoices`, `invoice_items`, `payments`

### MODULE K — Workflows & Automation (GHL Workflows)
The engine that makes everything feel like GHL.
- Trigger → conditions → actions builder. Start with a fixed, useful set, not infinite blocks:
  - Triggers: form submitted, deal stage changed, tag added, booking created, invoice overdue, task completed, new contact, date reached (e.g. 3 days after deal won)
  - Actions: send email, create task, assign user, move deal stage, add/remove tag, send internal notification, wait/delay, webhook out
- Workflow runs log per contact so nothing fires silently
- Agency playbooks ship as built-in recipes (speed-to-lead follow-up, review request after Won, onboarding task chain after Won, overdue invoice chase)
- New tables: `workflows`, `workflow_steps`, `workflow_runs`
- Build order rule: this comes AFTER CRM + Projects + Forms exist, because workflows only connect modules that already work.

### MODULE L — Reporting & Analytics (GHL Reporting)
- Sales: pipeline value, win rate, forecast, per-user performance
- Marketing: campaign stats, funnel conversion, lead source ROI
- Delivery: project progress, task completion, time per project, overdue heatmap
- Agency roll-up: every sub-account's headline numbers on one screen
- Scheduled PDF/email report to clients (this absorbs the Client Command Center monthly report idea)

### MODULE M — Reviews & Reputation (GHL Reputation) — Phase 4/5
- Auto review request (email/SMS) after Won deal or completed project, Google review link tracking, reviews inbox

### MODULE N — AI Layer (our second differentiator) — Phase 5
- AI chat widget for client websites, trained on their site/pages, conversations land in Module F inbox
- AI assist inside the app: draft replies, summarise a contact timeline, generate task lists from a project brief, draft email campaigns
- AI content assist in the social planner
- Every AI feature metered per sub-account (usage = upgrade lever)

### MODULE O — Client Portal
- The client role already exists. Portal = a clean, limited view for client users: their project progress (Module D), approvals (content + deliverables), files/assets, invoices, reports
- This is the merged successor of the Client Command Center and the Systems Leak Audit flow: Audit (free lead tool) → lead in CRM → Won → portal created automatically with the audit score as starting System Score. That funnel already works in the prototype; re-implement it on this codebase in Phase 2/3.

### MODULE P — Platform / SaaS layer (what makes it sellable, Phase 5)
- Agency can create sub-accounts in one click, from a **Snapshot** (template bundle: pipelines, workflows, forms, email templates, project templates, branding) — GHL's snapshots are its most loved feature; ours ships Tram playbooks as snapshots
- Plans & limits: contacts, users, emails/month, AI credits per plan; Stripe subscription billing per sub-account
- White label: agency domain (e.g. app.tramsystems.com), logo, colours; per-client custom login domain later
- Onboarding checklist per new sub-account, in-app help, audit log, backups/export per workspace
- Public pricing + signup on the marketing website, free trial

---

## 6. Build phases (in order — each phase ends shippable)

### PHASE 0 — Foundation (DONE, except one step)
- [x] App, auth, workspaces, roles, RLS pattern
- [x] CRM foundation migration written
- [x] Build errors fixed (6 Dec 2026)
- [ ] **Run the CRM foundation migration on the live Supabase project and verify the default pipeline seeds** ← do this first, before any UI work

### PHASE 1 — Sellable Core: CRM + Pipeline + Projects/Tasks (the MVP)
Goal: Tram runs its own agency in it daily, and a first client can be onboarded into a sub-account.
- Agency layer migration (agency flag + parent link on workspaces, agency switcher UI)
- Contacts & Companies: list, profile, timeline, tags, custom fields, CSV import
- Pipeline board: drag and drop deals, deal detail, multiple pipelines
- Projects & Tasks: projects, lists, board + list views, subtasks, comments, attachments, My Work, project templates
- Dashboard wired to real data (replace every hard coded number)
- Calendar: internal unified calendar (tasks + activities + bookings data model; booking pages come in Phase 2)
- Settings: team invite, roles, workspace branding (logo/colour)
- **Acceptance:** Tram's own real leads and one real client project live in the system for 2 full weeks with no spreadsheet on the side.

### PHASE 2 — Money + Lead Capture
- Products, invoices, payment links, Stripe connect per workspace
- Forms builder + hosted forms + embed
- Landing pages + funnels from templates (Module H Step 1), custom domains
- Public booking pages + Google Calendar sync
- Systems Leak Audit re-built on this stack feeding the CRM; Won deal → client portal auto-created (Module O v1)
- **Acceptance:** a stranger can land on a funnel, submit a form, get booked, get invoiced and pay — without anyone touching a spreadsheet.

### PHASE 3 — Conversations + Automation
- Unified inbox: email + webchat widget + FB/IG (Meta), then SMS/WhatsApp provider
- Workflows engine v1 (triggers/actions in §Module K) + 4 built-in Tram recipes
- Email campaigns v1 (builder, segments, sending via chosen provider, stats)
- **Acceptance:** new lead gets an automatic follow-up email + a task for a human within 1 minute, and the whole thread is visible on the contact.

### PHASE 4 — Marketing depth + Website editor
- Social planner with client approval flow
- Visual editor for pages/funnels + multi-page websites (Module H Step 2)
- Reviews module
- Reporting suite + scheduled client reports

### PHASE 5 — Sell it as SaaS
- Snapshots, plans/limits, Stripe subscription billing, white label domain, self-serve signup + trial
- AI layer v1 (chat widget + in-app assists, metered)
- **Acceptance:** a new client can sign up, get a snapshot-loaded sub-account, and be billed monthly — with Tram doing zero manual setup.

### PHASE 6 — Scale (only when clients demand it)
- Docs, goals, advanced automations (branching, webhooks in), marketplace/integrations, mobile app (PWA first)

---

## 7. Effort honesty

Estimates for a solo builder working with AI assistance (Claude Code style, in this repo), part-time alongside client work. Ranges, not promises:

| Phase | Rough effort |
|---|---|
| Phase 0 last step | 1 session |
| Phase 1 | 4–7 weeks part-time (Projects/Tasks is the biggest chunk) |
| Phase 2 | 3–5 weeks |
| Phase 3 | 4–6 weeks (Meta/WhatsApp approvals are the slow part, not code) |
| Phase 4 | 4–6 weeks |
| Phase 5 | 3–5 weeks |

Reality check: GHL is a company of hundreds. We are not cloning all of GHL — we are building the 20% of GHL that 95% of small clients actually use, plus ClickUp-grade project delivery that GHL lacks, aimed first at Tram's own clients.

---

## 8. Selling model (draft — Fahim to confirm)

GHL charges agencies $97–$497/mo and agencies resell sub-accounts. Our shape:

- **Tram internal:** free forever (it is ours), full everything
- **Client bundled:** the system is included inside Tram service packages (growth/software retainers) — this is the retention weapon: clients who run their business in our system do not churn
- **Standalone SaaS (Phase 5):** Starter $49/mo (CRM, pipeline, forms, booking), Growth $99/mo (+ projects, campaigns, inbox, automations), Scale $199/mo (+ AI, white label, more limits) — priced under GHL, justified by the built-in project management GHL lacks
- **Setup/snapshot fee:** one-time onboarding fee per client (playbook install + data import), pure margin

---

## 9. Risks and watch-outs

1. **Scope creep is the #1 killer.** The phase order exists so we always have something sellable. No Phase 3 work during Phase 1.
2. **Third-party approvals:** Meta app review and WhatsApp provider approval can take weeks. Start applications early (Phase 2) even though the features land in Phase 3.
3. **Email deliverability:** sending client campaigns from our infra can burn domain reputation. Use a proper provider, per-workspace sending domains (SPF/DKIM) from day one of Phase 3.
4. **Data safety:** one bug in RLS = one client seeing another's data = product dead. Every new table gets an RLS test with two test workspaces before shipping.
5. **Backup files in the repo:** dashboard folder still contains .backup files from earlier edits. Clean them before Phase 1 so nothing stale gets deployed or confused with live code.

---

## 10. Sprint 1 — the exact first work order (Phase 0 finish + Phase 1 start)

1. Run CRM foundation migration on live Supabase; verify tables, RLS and the seeded Sales Pipeline with a test login
2. Delete the .backup files in src/app/control/dashboard after confirming dashboard-client.tsx is the live version
3. Agency layer migration: agency marking + parent_agency_id + agency switcher in the dashboard sidebar (replacing the hard coded badges)
4. Contacts UI: /control/crm/contacts list + profile wired to real data (search, stage filter, add/edit)
5. Companies UI: list + profile linked to contacts/deals
6. Pipeline board: /control/pipeline with drag and drop on real deals data
7. Dashboard metrics wired to real counts (contacts, open deals value, tasks once Module D lands)
8. RLS cross-workspace test with two throwaway workspaces

When Sprint 1 is done, Tram's own leads move in and the spreadsheet era ends.

---

## 11. Decisions Fahim needs to make (before or during Phase 1)

1. **Agency hierarchy:** confirm the Agency → Sub-account model in §3 (recommended) — everything else hangs off this.
2. **Name:** keep selling it as "Tram Control", or give the SaaS its own product name for clients? (Code already says Tram Control.)
3. **Email provider:** Resend (simpler, pricier at scale) vs Amazon SES (cheaper, more setup). Recommendation: Resend for Phase 2 transactional, SES for Phase 3 campaigns.
4. **Website builder scope:** confirm templates-first (recommended) instead of a full drag-and-drop builder in v1.
5. **First pilot client:** which existing client becomes sub-account #1 in Phase 1 acceptance? Testing on a real client is what keeps the build honest.
6. **Repo visibility:** the GitHub repo is currently public (made public 6 Dec 2026 for cloning). Once real client logic lands, decide: back to private, or keep public. Recommendation: private before Phase 2.

---

*End of plan. Next step on approval: execute Sprint 1, item 1.*
