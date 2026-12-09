# TRAM SYSTEMS
## Next-Generation Agency Operating System — Developer Implementation Master Guide

**Project:** Tram Systems  
**Product direction:** Notion + GoHighLevel + Salesforce + HubSpot + AI-powered business operations  
**Primary objective:** Build a reliable, secure, complete operating system that can run a real digital agency without depending on separate tools for everyday operations.

---

# 1. PRODUCT VISION AND ENGINEERING PRINCIPLES

Tram Systems must evolve beyond a traditional CRM.

It should become a unified platform where an agency can manage its entire business lifecycle:

1. Capture a lead.
2. Track conversations and interactions.
3. Qualify the lead.
4. Create opportunities and proposals.
5. Convert the opportunity into a client.
6. Create a project and assign a team.
7. Manage tasks, documents, communication, and deadlines.
8. Track time, expenses, invoices, and payments.
9. Automate repetitive processes.
10. Report on performance and profitability.
11. Maintain a complete history of the client relationship.
12. Use AI to search, understand, and operate business information.

The system should support multiple agencies, multiple workspaces, multiple client accounts, multiple teams, and multiple projects without compromising data isolation.

## Core engineering principles

- One unified data architecture, not disconnected modules.
- Every important action must be traceable.
- Every workspace must have strict data isolation.
- Every module must respect user permissions.
- Every critical operation must handle errors correctly.
- Every automation must be reliable and recoverable.
- Every important entity must have a complete activity history.
- Every module must work on desktop, tablet, and mobile.
- Every new feature must be tested before being considered complete.
- Existing working functionality must never be removed simply to simplify implementation.

**Important:** Do not build superficial UI demonstrations. Every button, action, filter, form, workflow, and setting must perform its actual intended operation.

---

# 2. COMPLETE FEATURE ARCHITECTURE

Organize Tram Systems into these interconnected systems.

## A. CRM AND CUSTOMER RELATIONSHIP MANAGEMENT

The CRM should be the central source of truth for every business relationship.

### Contacts
- Complete contact profiles.
- Multiple email addresses and phone numbers.
- Contact ownership and assignment.
- Contact source and acquisition history.
- Tags, custom fields, and segments.
- Contact scoring and qualification.
- Contact status and lifecycle stage.
- Custom notes and attachments.
- Tasks, reminders, and follow-ups.
- Complete communication history.
- Related companies, deals, projects, invoices, and bookings.
- Duplicate detection and merging.
- Bulk editing, importing, exporting, and filtering.
- Contact archival and restoration.

### Companies
- Company profiles and business information.
- Multiple associated contacts.
- Company owner and account manager.
- Company-level notes and activity history.
- Related deals, projects, invoices, and communications.
- Company revenue and relationship value.
- Custom company fields.
- Company lifecycle and account health.

### Lead management
- Lead capture from forms, websites, funnels, and manual entry.
- Lead assignment and routing.
- Lead qualification stages.
- Lead scoring.
- Lead source tracking.
- Follow-up scheduling.
- Lead conversion into contacts, companies, and deals.
- Unqualified lead tracking.
- Duplicate prevention.
- Lead response-time tracking.

### Unified relationship timeline

Create a central timeline that combines:

- Calls.
- Messages.
- Emails.
- Notes.
- Meetings.
- Tasks.
- Status changes.
- Deal changes.
- Project updates.
- Invoice events.
- Payments.
- Form submissions.
- Automation events.
- Team actions.

Every important entity should display its relevant history in chronological order.

**Requirement:** A developer should be able to open a contact and understand the entire relationship without visiting five different modules.

---

## B. SALES AND REVENUE MANAGEMENT

Build a complete sales management system.

### Pipeline management
- Multiple customizable pipelines.
- Custom deal stages.
- Drag-and-drop deal movement.
- Deal ownership.
- Deal value and expected revenue.
- Expected close date.
- Probability and weighted forecasting.
- Deal source and attribution.
- Related contacts and companies.
- Deal notes and activities.
- Deal reminders.
- Lost reasons.
- Win/loss analysis.
- Pipeline conversion reports.

### Proposals and quotations
- Proposal builder.
- Reusable proposal templates.
- Custom proposal sections.
- Products and services.
- Pricing, quantities, discounts, and taxes.
- Terms and conditions.
- Client-facing proposal pages.
- Proposal status tracking.
- Approval and acceptance records.
- Proposal-to-invoice conversion.

### Sales forecasting
- Forecast by pipeline.
- Forecast by team member.
- Forecast by month and quarter.
- Expected versus actual revenue.
- Deal velocity.
- Conversion rates.
- Revenue projections.
- Lost opportunity analysis.

---

## C. UNIFIED CONVERSATION AND COMMUNICATION CENTER

This is one of the most important missing areas to develop.

Create a centralized inbox where the agency can manage customer conversations.

### Inbox features
- Unified conversation list.
- Contact and company identification.
- Conversation assignment.
- Team member mentions.
- Internal notes.
- Conversation labels and tags.
- Unread and read states.
- Open, pending, and resolved statuses.
- Priority levels.
- Search and filtering.
- Conversation history.
- Attachments and files.
- Saved replies.
- Conversation templates.
- Response-time tracking.
- Conversation ownership.
- Complete contact timeline synchronization.

### Communication architecture

Create a provider-independent communication layer with a common internal message format.

Support channel adapters for:
- Email.
- Website live chat.
- WhatsApp.
- Other supported messaging channels.
- Internal team communication.

The application should not depend on one communication provider's data structure. Each adapter should map its incoming and outgoing messages to the same internal conversation and message models.

### Email management
- Email composition.
- Email templates.
- Email history.
- Contact-based email association.
- Thread management.
- Drafts.
- Attachments.
- Scheduled messages.
- Delivery and failure status.
- Email activity tracking.

### Website live chat
- Embeddable chat widget.
- Visitor identification.
- Anonymous visitor sessions.
- Lead creation from conversations.
- Conversation assignment.
- Offline contact forms.
- Chat history.
- Configurable appearance.
- Website and workspace association.

---

## D. PROJECT MANAGEMENT — NOTION + CLICKUP LEVEL

The project system must be powerful enough to manage actual client delivery.

### Projects
- Project creation from templates.
- Project ownership.
- Project members.
- Client association.
- Project status and priority.
- Start and deadline dates.
- Milestones.
- Project progress.
- Project budget.
- Project documents.
- Project discussions.
- Project activity timeline.
- Project files.
- Project dependencies.
- Project health indicators.
- Project archiving.

### Tasks
- Task creation and assignment.
- Multiple assignees where appropriate.
- Due dates and reminders.
- Priorities.
- Statuses.
- Subtasks.
- Dependencies.
- Recurring tasks.
- Task comments.
- Attachments.
- Time tracking.
- Custom fields.
- Checklists.
- Task templates.
- Task activity history.
- Bulk editing.
- Task automation.

### Advanced task views
- List view.
- Kanban board.
- Calendar view.
- Timeline view.
- Gantt-style project view.
- Table view.
- My Tasks.
- Team Tasks.
- Overdue Tasks.
- Upcoming Tasks.
- Completed Tasks.

### Notion-style workspace documents

Develop a proper document and knowledge management system.

- Rich-text editor.
- Headings and formatting.
- Nested pages.
- Blocks and reusable content.
- Checklists.
- Tables.
- Images and attachments.
- Internal page links.
- Mentions.
- Comments.
- Document permissions.
- Version history.
- Autosave.
- Search.
- Templates.
- Project and client document association.

### Database-style views

Allow users to create configurable views over supported records.

- Custom columns.
- Filters.
- Sorting.
- Grouping.
- Saved views.
- Personal and shared views.
- Custom field display.
- Table and board presentations.

Do not create a separate database for every view. Views should operate on the underlying authorized records.

---

## E. AGENCY AND CLIENT ACCOUNT MANAGEMENT

Tram Systems must support a real agency operating model.

### Agency structure

Implement a hierarchy:

Agency → Agency Members → Workspaces → Clients → Projects → Tasks.

Support:
- Multiple agencies.
- Multiple workspaces per agency.
- Agency-level administrators.
- Workspace owners.
- Workspace managers.
- Employees.
- Contractors.
- Client users.
- Project-specific collaborators.

### Agency management
- Agency profile.
- Agency settings.
- Agency members.
- Member invitations.
- Member status.
- Workspace creation.
- Workspace assignment.
- Workspace switching.
- Agency-wide activity.
- Agency-level analytics.
- Workspace-level reporting.

### Client account management
- Client account profile.
- Account owner.
- Client contacts.
- Client projects.
- Client documents.
- Client communication.
- Client invoices.
- Client approvals.
- Client requests.
- Client activity history.
- Account health.
- Client onboarding checklist.

### Critical permission requirement

An agency administrator must not automatically receive unrestricted access to every client's private workspace data.

Implement explicit, auditable authorization for:
- Workspace membership.
- Agency support access.
- Client access.
- Project access.
- Document access.
- Financial access.
- Sensitive record access.

Every access path must be enforced on the server and through database security policies.

---

## F. CLIENT PORTAL

Build a professional client-facing portal.

Clients should be able to:

- Sign in securely.
- View their projects.
- View project progress.
- See milestones.
- Review assigned deliverables.
- Submit project requests.
- Upload files.
- Communicate with the agency.
- Review proposals.
- Approve or request changes.
- View invoices.
- View payment history.
- Download permitted documents.
- Track project activity.
- Manage their profile.

### Client approvals
- Deliverable submission.
- Client review.
- Approval or revision request.
- Feedback and comments.
- Approval history.
- Approval timestamps.
- Assigned reviewer.
- Notification to the responsible team.

Client portal users must only see explicitly authorized client information. Never expose internal notes, private team discussions, other clients' records, or internal financial information.

---

## G. FINANCE AND BUSINESS MANAGEMENT

Build finance around real business operations, not just invoice creation.

### Invoices
- Invoice creation.
- Invoice numbering.
- Invoice templates.
- Line items.
- Discounts.
- Tax configuration.
- Due dates.
- Partial payments.
- Payment history.
- Recurring invoices.
- Invoice status.
- Overdue tracking.
- PDF generation.
- Client invoice portal.
- Invoice reminders.
- Credit notes and adjustments.

### Expenses
- Expense records.
- Expense categories.
- Vendors.
- Expense attachments.
- Recurring expenses.
- Expense approvals.
- Expense ownership.
- Project-related expenses.
- Workspace-related expenses.
- Expense reporting.

### Payments
- Payment records.
- Manual payment recording.
- Payment allocation.
- Partial payment support.
- Refund and adjustment records.
- Payment reconciliation.
- Payment status history.

### Profitability
- Revenue by project.
- Revenue by client.
- Revenue by service.
- Expenses by project.
- Team time cost.
- Project profitability.
- Client profitability.
- Gross margin.
- Monthly revenue.
- Outstanding receivables.
- Cash flow overview.

### Financial integrity

Financial records must use reliable numeric precision, explicit currencies, transaction history, and server-side calculations.

Do not trust totals supplied by the browser. Recalculate and validate financial values on the server.

Never silently overwrite financial history. Use appropriate adjustment and reversal records.

---

## H. MARKETING AND GROWTH SYSTEM

Develop a connected marketing system.

### Websites and landing pages
- Website management.
- Landing page builder.
- Reusable sections.
- Page templates.
- Responsive layouts.
- Publishing and draft states.
- Page version history.
- Form embedding.
- Lead capture.
- SEO metadata.
- Custom tracking configuration.
- Page analytics.

### Funnels
- Multi-step funnels.
- Funnel stages.
- Landing pages.
- Forms.
- Thank-you pages.
- Conversion tracking.
- Funnel analytics.
- A/B testing architecture.
- Funnel templates.

### Forms
- Form builder.
- Custom fields.
- Validation rules.
- Conditional fields.
- File uploads.
- Multi-step forms.
- Form submissions.
- Spam prevention.
- Submission history.
- Lead assignment.
- Form-to-automation connections.

### Campaign management
- Campaign creation.
- Audience segmentation.
- Email campaign structure.
- Campaign templates.
- Draft and scheduled states.
- Campaign performance.
- Click and conversion tracking.
- Campaign-to-contact attribution.
- Unsubscribe and suppression management.

### Social content planning
- Content calendar.
- Draft posts.
- Content approval.
- Assigned content creators.
- Media library.
- Publishing status.
- Campaign association.
- Performance records.

Build these as connected modules using shared contacts, forms, campaigns, and analytics data.

---

## I. AUTOMATION ENGINE — PRODUCTION GRADE

The automation engine must become a reliable background processing system.

### Workflow builder

Support triggers such as:
- Contact created.
- Lead created.
- Form submitted.
- Deal stage changed.
- Deal won or lost.
- Task created.
- Task overdue.
- Project status changed.
- Invoice created.
- Invoice overdue.
- Payment recorded.
- Booking created.
- Client request submitted.
- Scheduled date reached.

### Conditions
- Field comparisons.
- AND/OR groups.
- Contact attributes.
- Deal attributes.
- Project attributes.
- Date conditions.
- Numeric conditions.
- Tag conditions.
- Membership and ownership conditions.

### Actions
- Create task.
- Update record.
- Assign team member.
- Add tag.
- Create deal.
- Create project.
- Send notification.
- Create reminder.
- Generate activity.
- Create internal note.
- Update workflow status.
- Execute supported communication actions.

### Reliability requirements

Implement:
- Durable job storage.
- Background worker processing.
- Retry policies.
- Exponential backoff.
- Idempotency keys.
- Duplicate execution prevention.
- Execution locking.
- Job timeouts.
- Dead-letter handling.
- Failed job recovery.
- Workflow versioning.
- Execution logs.
- Worker health monitoring.
- Scheduled job processing.
- Concurrency controls.
- Workflow cancellation.
- Manual retry.
- Execution history.

Do not depend on a page being open or a user visiting the application for scheduled automation to run.

A CRM operation should not fail merely because a secondary automation action failed. Record the automation failure and make it recoverable.

---

## J. BOOKINGS AND SCHEDULING

Develop a complete scheduling system.

- Booking types.
- Team member availability.
- Working hours.
- Breaks and unavailable dates.
- Booking duration.
- Buffer periods.
- Calendar views.
- Booking requests.
- Confirmation and cancellation.
- Rescheduling.
- Booking reminders.
- Client information.
- Meeting notes.
- Booking history.
- Team member calendar.
- Booking-to-contact relationship.
- Booking-to-project relationship.

Prevent double bookings through server-side conflict checks and appropriate database constraints or transactional logic.

---

## K. TEAM AND HUMAN RESOURCE OPERATIONS

### Team management
- Team directory.
- Member profiles.
- Departments.
- Job roles.
- Skills.
- Member availability.
- Workload.
- Task assignments.
- Project assignments.
- Performance metrics.
- Member activity.

### Work management
- Personal dashboards.
- My Tasks.
- My Projects.
- My Follow-ups.
- Workload overview.
- Overdue work.
- Time tracking.
- Work logs.
- Approval requests.

### Permission system

Implement granular roles and permissions.

Examples:
- CRM: view, create, edit, delete, export.
- Sales: view, manage, approve.
- Projects: view, manage, assign.
- Finance: view, create, approve, manage.
- Team: view, invite, manage.
- Settings: view and modify.
- Automation: view, create, publish, manage.
- Client portal: manage access.

Support role-based permissions and, where needed, record-level restrictions.

---

## L. ANALYTICS AND BUSINESS INTELLIGENCE

Create a unified analytics layer.

### Agency dashboard
- Revenue.
- Expenses.
- Profitability.
- New leads.
- Active deals.
- Conversion rates.
- Active clients.
- Active projects.
- Overdue tasks.
- Team workload.
- Outstanding invoices.
- Upcoming bookings.

### CRM analytics
- Lead sources.
- Lead conversion.
- Contact growth.
- Pipeline performance.
- Deal velocity.
- Sales performance.
- Lost opportunities.

### Project analytics
- Project progress.
- Project delays.
- Task completion.
- Time spent.
- Budget versus actual.
- Project profitability.

### Team analytics
- Task completion.
- Workload distribution.
- Project contributions.
- Time tracking.
- Overdue work.

### Reporting infrastructure
- Custom report builder.
- Filters and date ranges.
- Grouping and aggregation.
- Saved reports.
- Export functionality.
- Scheduled reports.
- Workspace-level access control.

Use optimized database queries and pre-aggregated summaries where necessary. Avoid loading entire datasets into the browser to calculate dashboard metrics.

---

# 3. AI OPERATING SYSTEM

AI should become a business operating layer across the application, not a standalone chatbot.

## AI assistant capabilities

Users should be able to ask:

- "Show me all overdue client projects."
- "Which leads need follow-up?"
- "Create a project for this client."
- "Summarize this client's history."
- "Show our most profitable projects."
- "Find all unpaid invoices."
- "Create tasks for the new project."
- "What should our team work on today?"
- "Summarize this week's agency performance."

### AI capabilities
- Natural-language search.
- Business data summaries.
- Contact summaries.
- Project summaries.
- Meeting summaries.
- Report generation.
- Task suggestions.
- Follow-up recommendations.
- Workflow suggestions.
- Document generation.
- Business insights.
- Context-aware assistance.

### AI action security

AI must never bypass normal application permissions.

Every AI operation must:
1. Identify the authenticated user.
2. Identify the active agency and workspace.
3. Check access to the requested records.
4. Validate the proposed operation.
5. Request confirmation for sensitive or destructive actions.
6. Execute through existing authorized server-side business logic.
7. Record the action in the activity log.

AI must not receive unrestricted database credentials or arbitrary database execution privileges.

Use structured tool definitions and validated inputs rather than allowing uncontrolled SQL execution.

---

# 4. SECURITY AND INFRASTRUCTURE — HIGHEST PRIORITY

Security must be part of the foundation, not a final development phase.

## A. Authentication and session security

Implement:
- Secure authentication flows.
- Server-side session verification.
- Secure cookie handling.
- Session expiration.
- Session revocation.
- Logout from all sessions.
- Password recovery.
- Email verification where applicable.
- Protection against account enumeration.
- Login attempt controls.
- Secure callback handling.
- Account status checks.

Never trust a user ID, workspace ID, role, or permission supplied by the browser.

Always derive identity from the verified server-side session.

## B. Authorization architecture

Create a centralized authorization system.

Every protected operation must verify:
- Authenticated user.
- Active membership.
- Agency membership where relevant.
- Workspace membership.
- Resource ownership or permitted access.
- Required role and permission.
- Record-level restrictions.

Do not duplicate inconsistent permission logic across individual pages.

Create reusable server-side authorization helpers and use them consistently.

## C. Supabase Row Level Security

Audit every database table.

Every workspace-owned table must have appropriate RLS policies.

Review:
- SELECT.
- INSERT.
- UPDATE.
- DELETE.
- Relationship-based access.
- Nested records.
- Client portal access.
- Agency access.
- Financial records.
- Attachments and storage objects.
- Background worker operations.

Test both authorized and unauthorized access.

Important:
- Never expose service-role credentials to client-side code.
- Never disable RLS to make a feature work.
- Never assume a hidden UI element is a security control.
- Never rely only on frontend workspace filtering.
- Ensure storage policies match database access rules.

## D. Database integrity

Implement:
- Foreign key constraints.
- Unique constraints.
- Check constraints.
- Appropriate NOT NULL constraints.
- Referential integrity.
- Safe deletion behavior.
- Transactional operations.
- Indexes for real query patterns.
- Consistent timestamps.
- Explicit currency and numeric precision.
- Safe migration practices.

Audit all migrations for:
- Duplicate migration version numbers.
- Missing dependencies.
- Destructive operations.
- Incorrect defaults.
- Missing indexes.
- Incomplete RLS policies.
- Inconsistent schema changes.

Resolve duplicate migration versions before treating the migration history as reliable for new installations.

Create a verified baseline migration strategy so a clean environment can be provisioned reproducibly.

## E. API and server action security

All server actions and API routes must:
- Authenticate the user.
- Authorize the requested resource.
- Validate all inputs.
- Validate identifiers.
- Enforce workspace boundaries.
- Handle database errors.
- Prevent mass assignment.
- Apply rate limits to sensitive operations.
- Return safe error messages.
- Avoid leaking internal database details.

Use strict schemas for input validation.

Never trust hidden form fields or client-submitted ownership information.

Do not return secrets, internal tokens, private data, or unnecessary database fields.

## F. Web security

Implement protection against:
- Cross-site scripting.
- Cross-site request forgery where relevant.
- SQL injection.
- Insecure direct object references.
- Open redirects.
- Server-side request forgery.
- Unsafe file uploads.
- Broken access control.
- Session fixation.
- Brute-force attacks.
- Sensitive information exposure.

Use safe output rendering, strict validation, secure redirects, and appropriate security headers.

## G. File and storage security

Create a secure file management architecture.

Requirements:
- Private storage by default.
- Workspace-aware storage paths.
- File access authorization.
- Signed download URLs with limited validity.
- Upload size limits.
- File type validation.
- Filename sanitization.
- Safe handling of untrusted files.
- Attachment ownership.
- File deletion and retention rules.
- Access logs for sensitive files.

Do not make private client documents publicly accessible.

## H. Audit logs

Create a reliable audit log for important operations.

Record:
- Actor.
- Agency.
- Workspace.
- Action.
- Entity type.
- Entity ID.
- Timestamp.
- Relevant before/after changes.
- Request or correlation ID.
- Origin where appropriate.

Audit:
- Authentication and account changes.
- Role and permission changes.
- Data exports.
- Financial changes.
- Client access.
- Record deletion.
- Automation changes.
- Sensitive settings changes.

Audit records must not be casually editable or deletable by ordinary users.

## I. Rate limiting and abuse protection

Implement rate limits for:
- Authentication.
- Password recovery.
- Public forms.
- Public booking routes.
- Search.
- File uploads.
- AI actions.
- Bulk operations.
- Sensitive API routes.

Use appropriate request throttling, abuse detection, and safe failure behavior.

## J. Secrets and environment configuration

- Keep secrets server-side.
- Separate development, staging, and production environments.
- Validate required environment variables at startup.
- Never commit `.env` files.
- Rotate exposed credentials.
- Avoid logging secrets.
- Maintain a documented environment setup.
- Ensure preview deployments cannot accidentally access production data.

---

# 5. DATABASE ARCHITECTURE AND DATA MODEL

Create a consistent data ownership model.

All business entities should have clear relationships and ownership.

Recommended conceptual structure:

**Platform**
- users
- profiles
- sessions
- platform_settings

**Agency**
- agencies
- agency_members
- agency_roles
- agency_permissions
- workspaces

**CRM**
- contacts
- companies
- contact_companies
- leads
- segments
- tags
- custom_fields
- custom_field_values

**Sales**
- pipelines
- pipeline_stages
- deals
- deal_contacts
- proposals
- proposal_items
- products
- services

**Communication**
- conversations
- conversation_participants
- messages
- message_attachments
- communication_channels
- message_events
- saved_replies

**Operations**
- projects
- milestones
- tasks
- subtasks
- task_dependencies
- task_comments
- project_documents
- time_entries

**Finance**
- invoices
- invoice_items
- payments
- expenses
- expense_categories
- financial_adjustments

**Growth**
- websites
- pages
- funnels
- funnel_steps
- forms
- form_submissions
- campaigns
- campaign_events

**Automation**
- workflows
- workflow_versions
- workflow_executions
- automation_jobs
- automation_logs
- scheduled_jobs

**Platform operations**
- notifications
- audit_logs
- activity_events
- attachments
- search_records

This is a conceptual inventory, not an instruction to create every table blindly. Reuse existing tables where they already represent the correct entity. Avoid unnecessary duplication.

## Data architecture rules

- Use UUID identifiers consistently.
- Add workspace and ownership relationships where appropriate.
- Use foreign keys.
- Index common filters and joins.
- Use database transactions for multi-record operations.
- Prevent duplicate relationships.
- Define safe deletion and archival behavior.
- Keep audit history separate from mutable business records.
- Use consistent timestamp and timezone handling.
- Use migrations for every schema change.

---

# 6. PERFORMANCE AND SCALABILITY

The platform must remain responsive as records, users, projects, and workspaces grow.

## Frontend performance
- Avoid unnecessary client-side rendering.
- Use server components where appropriate.
- Keep client components small.
- Avoid duplicate data fetching.
- Avoid repeated authentication checks within the same request.
- Use pagination for large datasets.
- Debounce search.
- Use optimistic updates carefully.
- Prevent unnecessary rerenders.
- Lazy-load heavy modules.
- Avoid loading every dashboard widget simultaneously.
- Provide loading skeletons and useful empty states.

## Database performance
- Audit slow queries.
- Add indexes based on actual query plans.
- Avoid N+1 queries.
- Avoid unnecessary joins.
- Use pagination and cursor-based retrieval where appropriate.
- Aggregate dashboard metrics in the database.
- Avoid repeated full-table counts.
- Review connection usage.
- Keep transactions short.
- Monitor query performance.

## Background processing

Move slow operations out of interactive requests.

Examples:
- Automation.
- Report generation.
- Large exports.
- Bulk updates.
- Scheduled notifications.
- Document processing.
- Campaign processing.

Use durable jobs with retry, locking, and execution history.

## Search infrastructure

Create a unified search service across:
- Contacts.
- Companies.
- Deals.
- Projects.
- Tasks.
- Documents.
- Invoices.
- Conversations.

Search must respect workspace and record permissions.

Support:
- Partial matching.
- Filters.
- Recent searches.
- Search ranking.
- Pagination.
- Useful result previews.

---

# 7. ENGINEERING QUALITY AND DEVELOPER EXPERIENCE

## Code architecture

Maintain clear separation between:

- UI components.
- Server actions.
- Business logic.
- Database access.
- Authorization.
- Validation.
- Background jobs.
- Integrations.
- Shared types.

Do not put complex business logic directly inside React components.

Use reusable service functions for operations shared across routes and modules.

## TypeScript quality

- Avoid `any` unless justified.
- Use strict types.
- Validate external and database input.
- Define reusable domain types.
- Keep API contracts consistent.
- Handle nullable database values explicitly.
- Avoid unsafe type assertions.

## Error handling

Create consistent error handling.

Every operation must distinguish:
- Validation errors.
- Authentication errors.
- Authorization errors.
- Not-found errors.
- Conflict errors.
- Database errors.
- External integration errors.
- Unexpected internal errors.

Do not silently ignore database failures.

Do not display success notifications when an operation has failed.

Do not use broad catch-and-continue behavior for critical business operations.

## Testing infrastructure

Create a proper testing strategy.

### Unit tests
- Validation.
- Permissions.
- Business calculations.
- Workflow conditions.
- Financial calculations.
- Data transformation.

### Integration tests
- Authentication.
- Workspace access.
- CRM operations.
- Project operations.
- Invoice operations.
- Automation execution.
- Client portal access.

### Security tests
- Cross-workspace access attempts.
- Unauthorized record modification.
- Unauthorized exports.
- Client portal isolation.
- Storage access restrictions.
- Role escalation attempts.

### End-to-end tests
- Lead-to-client lifecycle.
- Client onboarding.
- Deal-to-project conversion.
- Project delivery.
- Invoice and payment lifecycle.
- Client approval.
- Automation execution.

### Continuous integration

Configure automated checks for every pull request:

1. Dependency installation.
2. TypeScript checks.
3. Linting.
4. Unit tests.
5. Integration tests where practical.
6. Production build.
7. Migration validation.

A pull request must not be considered ready simply because the development server runs.

---

# 8. USER EXPERIENCE AND INTERFACE QUALITY

The application must feel like a premium professional operating system.

## Design principles
- Warm white and red brand direction.
- Premium glass and subtle blur effects.
- Consistent typography.
- Clear information hierarchy.
- Responsive layouts.
- Accessible contrast.
- Consistent spacing.
- Reusable design tokens.
- Fast interactions.
- Minimal unnecessary animation.

## Navigation
- Consistent sidebar.
- Workspace switching.
- Agency switching.
- Global search.
- Quick actions.
- Recent records.
- Favorites.
- Notifications.
- User profile and settings.

## Productivity features
- Global command menu.
- Keyboard shortcuts.
- Quick-create actions.
- Saved filters.
- Recent items.
- Drag-and-drop where appropriate.
- Bulk actions.
- Contextual actions.
- Reusable templates.

## Reliability in the UI
- Every action has loading feedback.
- Every failure has a useful message.
- Destructive actions require confirmation.
- Forms preserve valid user input after errors.
- Empty states explain the next useful action.
- Long-running operations show progress.
- Mobile layouts must not hide essential actions.

Do not redesign working screens without understanding their existing data flow.

---

# 9. REQUIRED DEVELOPMENT PHASES

Implement the system in phases. Do not start every module simultaneously.

## Phase 1 — Stabilize the foundation

**Highest priority**

- Audit the existing database schema.
- Resolve duplicate migration version numbers.
- Establish a reproducible database baseline.
- Audit all RLS policies.
- Audit authentication and session handling.
- Centralize authorization.
- Fix error handling in existing CRM actions.
- Review workspace and agency access.
- Add automated testing infrastructure.
- Add CI checks.
- Add application error monitoring.
- Establish a staging environment.
- Verify production build and deployment.

**Completion condition:** Existing functionality works reliably, and unauthorized users cannot access other workspaces' information.

## Phase 2 — Complete the agency operating lifecycle

- Improve CRM relationship timelines.
- Complete sales and deal workflows.
- Connect deal conversion to projects.
- Complete project and task operations.
- Improve team roles and permissions.
- Complete client onboarding.
- Improve client portal.
- Complete proposals and invoice lifecycle.
- Add project profitability and time tracking.
- Build agency-level operational dashboards.

**Completion condition:** The agency can manage a real client from lead acquisition to project completion and payment.

## Phase 3 — Communication and marketing

- Unified inbox.
- Conversation architecture.
- Email management.
- Website chat.
- Communication history.
- Campaign management.
- Website and funnel improvements.
- Lead attribution.
- Booking improvements.
- Client approval workflows.

**Completion condition:** The agency can manage its lead and client communication without losing relationship history.

## Phase 4 — Reliable automation

- Durable job queue.
- Background worker.
- Scheduled execution.
- Retry and failure recovery.
- Workflow versioning.
- Execution monitoring.
- Automation templates.
- Cross-module workflow actions.

**Completion condition:** Critical automations run reliably without requiring an open browser session.

## Phase 5 — Notion-level productivity and business intelligence

- Rich document editor.
- Nested pages.
- Database-style views.
- Saved views.
- Global search.
- Advanced analytics.
- Custom reporting.
- Business performance dashboards.
- Better knowledge management.

**Completion condition:** Users can manage business information, projects, and knowledge from one connected workspace.

## Phase 6 — AI and platform expansion

- AI command center.
- Permission-aware AI search.
- Context-aware summaries.
- AI-generated tasks and documents.
- Workflow recommendations.
- Business insights.
- Advanced reporting.
- Reusable platform modules.
- Public developer and integration architecture.

**Completion condition:** AI can safely assist with real business operations through existing authorized application services.

---

# 10. NON-NEGOTIABLE DEFINITION OF DONE

A feature is not complete just because its screen looks finished.

Every feature must satisfy these requirements:

1. Database schema is correct.
2. Migration is included.
3. RLS policies are implemented and tested.
4. Server-side authorization is implemented.
5. Input validation is implemented.
6. Error handling is implemented.
7. Loading states are implemented.
8. Empty states are implemented.
9. Mobile responsiveness is checked.
10. Activity history is recorded where appropriate.
11. Related modules are updated correctly.
12. Automated tests are added.
13. Existing functionality is not broken.
14. Production build passes.
15. Documentation is updated.

For critical operations, include tests proving that unauthorized users cannot read, create, modify, export, or delete records.

---

# 11. RULES FOR THE DEVELOPER WORKING ON THIS REPOSITORY

Before implementing any feature:

1. Inspect the current main branch.
2. Read the existing architecture.
3. Inspect the relevant components and server actions.
4. Inspect the related database migrations.
5. Understand the existing RLS policies.
6. Identify dependencies on other modules.
7. Make a clear implementation plan.
8. Preserve existing working functionality.

During implementation:

- Work in small, reviewable changes.
- Use database migrations for schema changes.
- Include the complete SQL migration code in the implementation report.
- Never bypass RLS for convenience.
- Never hardcode permissions.
- Never fake backend functionality.
- Never silently swallow important errors.
- Avoid duplicate tables and duplicate business logic.
- Avoid introducing unnecessary libraries.
- Keep the existing Next.js, React, TypeScript, Tailwind, and Supabase architecture unless a documented technical reason justifies a change.
- Preserve existing branding and design direction.
- Never overwrite environment files or production data.
- Never push unfinished or unverified work directly to the main branch.

After implementation:

1. Run lint.
2. Run type checks.
3. Run tests.
4. Run the production build.
5. Validate migrations.
6. Test RLS and permissions.
7. Test related workflows.
8. Review the changes.
9. Document known limitations.
10. Provide a concise completion report.

---

# 12. REQUIRED FINAL DEVELOPER REPORT

After each development phase, provide:

**1. Completed features**
- What was implemented.
- Which modules were affected.

**2. Technical changes**
- Files created.
- Files modified.
- Database migrations added.
- New functions and services.

**3. Security**
- RLS changes.
- Authorization changes.
- Validation changes.
- Security tests performed.

**4. Testing**
- Lint result.
- TypeScript result.
- Unit and integration test results.
- Production build result.
- Manual verification.

**5. Remaining issues**
- Known bugs.
- Incomplete functionality.
- Performance concerns.
- Technical debt.

**6. Git status**
- Branch.
- Commit.
- Whether changes are pushed.
- Whether the main branch is safe to deploy.

---

# FINAL PRODUCT STANDARD

Tram Systems should become a single operating environment where an agency can:

- Acquire and manage leads.
- Manage every client relationship.
- Run sales pipelines.
- Communicate with clients.
- Build websites and funnels.
- Manage campaigns.
- Schedule meetings.
- Deliver projects.
- Organize knowledge and documents.
- Manage employees and contractors.
- Track time and workload.
- Create proposals and invoices.
- Track payments and expenses.
- Understand business profitability.
- Automate repetitive operations.
- Give clients a professional portal.
- Analyze the entire agency.
- Use AI to understand and operate the business.

**The most important engineering goal: Everything must work together.**

A contact should connect to its conversations, deals, projects, tasks, documents, invoices, payments, and activity history. A project should connect to its client, team, tasks, files, time entries, expenses, and profitability. Automations should be able to operate across these systems through secure, validated services.

Do not build a collection of separate tools that happen to share a sidebar.

Build one connected, secure, intelligent business operating system.

**The first release must be dependable enough to operate Tram Systems internally as a real agency. The next releases should make it powerful enough for other agencies to operate their entire businesses on it.**
