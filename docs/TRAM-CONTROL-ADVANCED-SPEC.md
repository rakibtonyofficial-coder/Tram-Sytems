> Received from Fahim on 2026-12-06. Governing build specification (together with TRAM-CONTROL-PRODUCT-VISION.md). NOTE: the received text ends mid-sentence at Page 11.3 Departments — the remainder had not been sent yet when this file was saved.

# TRAM CONTROL — ADVANCED PAGE-BY-PAGE PRODUCT & DEVELOPMENT SPECIFICATION

**Company:** Tram Systems  
**Product:** Tram Control  
**Product category:** Advanced Business Operating System / Agency Management Platform  
**Product direction:** GoHighLevel + Salesforce + HubSpot + ClickUp capabilities in one integrated platform.

---

# IMPORTANT DEVELOPMENT DIRECTIVE

We are NOT developing AI features at this stage.

AI Command Center, AI chat, AI memory, AI agents, AI-generated workflows and AI business intelligence must be postponed until the entire core platform is developed and functional.

Our immediate objective is to build a powerful, fully operational business platform using conventional software engineering, database logic, automation rules and reliable workflows.

Every page must be production-oriented.

Do not create pages that only display static cards, fake charts, dummy records or buttons without functionality.

Every major feature must connect to the actual Supabase database.

Before creating new pages, inspect the existing project and reuse the current architecture, authentication, workspace context and components.

Do not break existing authentication, workspace setup, dashboard or styling.

# PART 1 — GLOBAL PLATFORM ARCHITECTURE

## 1. Global Navigation

Create a professional, scalable navigation system with the following modules.

### Main navigation

1. Overview
2. CRM
3. Sales
4. Projects
5. Tasks
6. Conversations
7. Marketing
8. Automation
9. Finance
10. Analytics
11. Team
12. Client Portal
13. Integrations
14. Settings

Each module should have its own navigation submenu where appropriate.

Examples:

**CRM**
- Contacts
- Companies
- Leads
- Segments
- Import & Export

**Sales**
- Opportunities
- Pipelines
- Activities
- Proposals
- Products & Services
- Forecasting

**Projects**
- All Projects
- Project Templates
- Milestones
- Time Tracking
- Deliverables

**Finance**
- Overview
- Invoices
- Payments
- Expenses
- Recurring Billing
- Financial Reports

The navigation must be responsive and work smoothly on mobile, tablet and desktop.

## 2. Global Platform Features

These features should be available throughout the platform.

### Global Search
- Search contacts, companies, deals, projects, tasks and invoices.
- Search by name, email, phone, company and record ID.
- Show categorized results.
- Open the corresponding record directly.
- Support recent searches.
- Respect workspace permissions.

### Notifications Center
- Task assignments.
- Deal updates.
- New leads.
- Project deadlines.
- Client messages.
- Invoice updates.
- Payment notifications.
- Automation failures.
- Team activity.

Include unread/read status, notification preferences and relevant deep links.

### Global Create Menu
A universal quick-create menu for:
- Contact
- Company
- Lead
- Deal
- Project
- Task
- Activity
- Invoice
- Expense
- Campaign

### User Profile Menu
- Profile information.
- Personal preferences.
- Notification preferences.
- Security.
- Active workspace.
- Workspace switching.
- Logout.

### Global Record Activity
Important record changes should create activity history with:
- User.
- Action.
- Timestamp.
- Previous value where appropriate.
- New value.
- Related record.

---

# PART 2 — PAGE-BY-PAGE FUNCTIONAL SPECIFICATION

# MODULE 01: BUSINESS OVERVIEW

Route: `/control/dashboard`

This is the central overview of the entire workspace.

It must not be a decorative dashboard. It should summarize actual business activity.

## Page sections

### A. Business Summary
Display:
- Total revenue.
- Revenue this month.
- Outstanding invoices.
- Total expenses.
- Net profit where supported by available financial data.
- Total contacts.
- Active leads.
- Open deals.
- Active projects.
- Overdue tasks.

Every metric must come from real database queries.

### B. Revenue Analytics
- Revenue over time.
- Monthly comparison.
- Revenue by client.
- Revenue by service.
- Revenue by project.
- Payment collection trends.

Date filters:
- Today.
- Last 7 days.
- Last 30 days.
- This month.
- Last month.
- This quarter.
- This year.
- Custom range.

### C. Sales Overview
- Leads generated.
- Open opportunities.
- Won deals.
- Lost deals.
- Conversion rate.
- Pipeline value.
- Average deal size.

### D. Project Overview
- Active projects.
- Completed projects.
- Projects at risk.
- Overdue projects.
- Project completion percentage.

### E. Tasks & Productivity
- My tasks.
- Overdue tasks.
- Tasks due today.
- Completed tasks.
- Team workload.
- Upcoming deadlines.

### F. Recent Business Activity
Display a chronological feed of:
- New contacts.
- New deals.
- Deal stage changes.
- Project updates.
- Task completion.
- Invoice creation.
- Payment received.
- Team activity.

### G. Upcoming Schedule
Display:
- Meetings.
- Follow-ups.
- Project deadlines.
- Task deadlines.
- Scheduled activities.

### H. Quick Actions
Create contact, deal, project, task, invoice and expense.

All dashboard widgets should support appropriate drill-down navigation.

Users should be able to click a metric and open the filtered underlying records.

---

# MODULE 02: CRM — CUSTOMER RELATIONSHIP MANAGEMENT

CRM should be one of the most powerful areas of Tram Control.

## Page 2.1 — Contacts

Route: `/control/crm/contacts`

Build a complete contact management system.

### Contact data

- First name.
- Last name.
- Full name.
- Email.
- Primary phone.
- Secondary phone.
- Profile image.
- Company association.
- Job title.
- Department.
- Contact owner.
- Source.
- Lifecycle stage.
- Lead status.
- Tags.
- Custom fields.
- Address.
- City.
- Country.
- Website.
- Social profiles.
- Description.
- Created date.
- Last contacted date.

### Contact management functions

- Create contact.
- Edit contact.
- Delete contact with confirmation.
- Archive contact.
- Restore archived contact.
- Merge duplicate contacts.
- Add multiple tags.
- Assign contact owner.
- Associate with company.
- Associate with multiple deals where appropriate.
- Add notes.
- Add tasks.
- Schedule meetings.
- Log calls and emails.
- View full activity history.

### Advanced table features

- Search.
- Sort.
- Pagination.
- Column visibility.
- Column resizing where practical.
- Saved filters.
- Bulk selection.
- Bulk edit.
- Bulk tag assignment.
- Bulk owner assignment.
- Bulk archive.
- Export CSV.
- Import CSV.

### Contact segmentation

Create dynamic and manual contact segments.

Examples:
- Contacts created this month.
- Customers with no recent activity.
- Contacts from a specific source.
- Contacts assigned to a team member.
- Customers with open deals.
- Contacts with overdue follow-ups.

Dynamic segments should update when matching records change.

## Page 2.2 — Contact Details

Route: `/control/crm/contacts/[id]`

This is a full contact workspace.

### Header
- Name.
- Profile image.
- Company.
- Job title.
- Contact owner.
- Lifecycle stage.
- Tags.
- Quick actions.

### Quick actions
- Edit.
- Call.
- Email.
- Create deal.
- Create task.
- Schedule meeting.
- Add note.
- Create invoice.
- Archive.

### Contact overview
- Contact information.
- Company details.
- Owner.
- Source.
- Important dates.
- Custom fields.

### Related records
- Deals.
- Projects.
- Tasks.
- Invoices.
- Payments.
- Conversations.
- Meetings.

### Activity timeline
A chronological history of:
- Notes.
- Calls.
- Emails.
- Meetings.
- Deal changes.
- Tasks.
- Project updates.
- Invoices.
- Payments.

### Internal notes
Allow team members with appropriate permission to create internal notes.

Notes must include author and timestamp.

## Page 2.3 — Companies

Route: `/control/crm/companies`

Build a business account management system similar to Salesforce Accounts.

### Company fields
- Company name.
- Website.
- Industry.
- Company size.
- Phone.
- Email.
- Address.
- Country.
- Annual revenue.
- Description.
- Account owner.
- Account status.
- Tags.
- Custom fields.

### Features
- Create and edit companies.
- Associate multiple contacts.
- Associate multiple deals.
- Associate projects.
- Account notes.
- Account activity.
- Company-level tasks.
- Company revenue overview.
- Contact relationship overview.
- Duplicate detection.
- Bulk operations.
- Import/export.

## Page 2.4 — Leads

Route: `/control/crm/leads`

Create a dedicated lead qualification and management system.

### Lead information
- Lead name.
- Email.
- Phone.
- Company.
- Lead source.
- Campaign source.
- Lead owner.
- Lead status.
- Lead score.
- Industry.
- Budget.
- Requirements.
- Expected purchase timeline.
- Last activity.
- Next follow-up.

### Lead statuses
- New.
- Contacted.
- Qualified.
- Unqualified.
- Nurturing.
- Converted.
- Lost.

### Lead functions
- Assign leads.
- Reassign leads.
- Qualify or disqualify.
- Convert to contact/company/deal.
- Schedule follow-ups.
- Add notes.
- Record interactions.
- Track lead source.
- Track conversion history.

Lead conversion must preserve the original information and relationship history.

## Page 2.5 — Segments

Route: `/control/crm/segments`

Create saved audience and customer segments.

### Features
- Create segment.
- Name and describe segment.
- Define filter conditions.
- Combine conditions using AND/OR.
- Save segment.
- Update segment.
- Delete segment.
- View matching contacts.
- Display segment size.
- Export matching contacts.

---

# MODULE 03: SALES MANAGEMENT

This module should provide advanced sales capabilities comparable to a professional CRM.

## Page 3.1 — Opportunities

Route: `/control/sales/opportunities`

Manage every business opportunity.

### Deal fields
- Deal name.
- Company.
- Primary contact.
- Pipeline.
- Pipeline stage.
- Deal owner.
- Deal value.
- Currency.
- Expected close date.
- Probability.
- Weighted value.
- Deal source.
- Priority.
- Description.
- Lost reason.
- Custom fields.

### Features
- Create opportunity.
- Edit opportunity.
- Change owner.
- Move between stages.
- Change expected close date.
- Add products/services.
- Add notes.
- Add activities.
- Associate contacts.
- Associate companies.
- View deal history.
- Mark as won.
- Mark as lost.
- Reopen where permitted.

### Sales calculations
- Total pipeline value.
- Weighted pipeline value.
- Won revenue.
- Lost revenue.
- Average deal value.
- Win rate.
- Average sales cycle.

### Advanced filters
- Pipeline.
- Stage.
- Owner.
- Deal value.
- Expected close date.
- Status.
- Source.

## Page 3.2 — Pipelines

Route: `/control/sales/pipelines`

Build a fully customizable pipeline system.

### Pipeline management
- Create multiple pipelines.
- Rename pipelines.
- Edit descriptions.
- Set default pipeline.
- Archive pipelines.
- Configure stage order.
- Configure stage probability.
- Configure stage color.
- Add stages.
- Remove stages with safeguards.
- Reorder stages through drag and drop.

### Default stages

- New.
- Qualified.
- Proposal.
- Negotiation.
- Won.
- Lost.

Users must be able to customize these stages.

### Pipeline board

Create a Kanban board with:
- Deal cards.
- Deal value.
- Contact.
- Company.
- Owner.
- Expected close date.
- Priority.
- Stage.

Support drag-and-drop stage movement.

A drag-and-drop action must update the database and record the stage change in activity history.

### Pipeline analytics
- Deal count by stage.
- Value by stage.
- Conversion between stages.
- Pipeline velocity.
- Won/lost comparison.

## Page 3.3 — Sales Activities

Route: `/control/sales/activities`

Manage sales-related interactions.

Activity types:
- Calls.
- Emails.
- Meetings.
- Follow-ups.
- Tasks.
- Notes.
- Demonstrations.
- Proposals.

Functions:
- Schedule activity.
- Assign owner.
- Associate with contact.
- Associate with company.
- Associate with deal.
- Set due date.
- Set reminder.
- Mark complete.
- Reschedule.
- View activity history.

## Page 3.4 — Products & Services

Route: `/control/sales/products`

Build a service and product catalog.

Fields:
- Name.
- SKU or service code.
- Description.
- Category.
- Type.
- Price.
- Cost.
- Currency.
- Tax settings.
- Active status.
- Image where appropriate.

Features:
- Product CRUD.
- Service CRUD.
- Categories.
- Search and filters.
- Pricing management.
- Archive.
- Associate with deals.
- Associate with proposals.
- Associate with invoices.

## Page 3.5 — Proposals & Quotations

Route: `/control/sales/proposals`

Create professional business proposals.

### Proposal creation
- Select client.
- Select company.
- Add products/services.
- Add custom line items.
- Set quantities.
- Set unit prices.
- Add discounts.
- Add taxes.
- Add terms and conditions.
- Add expiry date.
- Add notes.
- Calculate subtotal and total.

### Proposal statuses
- Draft.
- Sent.
- Viewed.
- Accepted.
- Rejected.
- Expired.

### Functions
- Create proposal.
- Edit draft.
- Duplicate proposal.
- Generate PDF.
- Send through configured email integration.
- Track status.
- Record acceptance.
- Convert accepted proposal into a deal or project through an explicit workflow.

Do not claim a proposal was sent unless the sending provider confirms it.

## Page 3.6 — Sales Forecasting

Route: `/control/sales/forecasting`

Display:
- Expected revenue.
- Weighted revenue.
- Revenue by pipeline.
- Revenue by salesperson.
- Expected closing dates.
- Won revenue.
- Monthly sales target.
- Actual versus target.

Provide forecast periods:
- Monthly.
- Quarterly.
- Yearly.

Forecasts must be calculated from real opportunity data and clearly identify assumptions.

---

# MODULE 04: PROJECT MANAGEMENT

Build an advanced project delivery system comparable to ClickUp or Asana.

## Page 4.1 — All Projects

Route: `/control/projects`

Project information:
- Project name.
- Client.
- Company.
- Project status.
- Priority.
- Start date.
- Due date.
- Budget.
- Billing type.
- Progress.
- Description.
- Tags.

### Project statuses
- Planning.
- Not Started.
- In Progress.
- On Hold.
- At Risk.
- Completed.
- Cancelled.

### Features
- Create project.
- Edit project.
- Archive project.
- Duplicate project.
- Assign project manager.
- Add team members.
- Add milestones.
- Add tasks.
- Add project files.
- Add comments.
- Track progress.
- Track project budget.
- View project activity.

### Views
- List.
- Board.
- Calendar.
- Timeline.
- Table.

Each view should use the same underlying project records.

## Page 4.2 — Project Details

Route: `/control/projects/[id]`

A full project workspace.

### Overview tab
- Project summary.
- Client details.
- Project manager.
- Team members.
- Timeline.
- Completion percentage.
- Budget.
- Upcoming deadlines.
- Risks and blockers.

### Tasks tab
- Project tasks.
- Subtasks.
- Task assignments.
- Priority.
- Status.
- Due dates.
- Dependencies.

### Milestones tab
- Milestone name.
- Description.
- Due date.
- Completion status.
- Related tasks.

### Files tab
- Upload files.
- Download files.
- Organize folders.
- Associate files with tasks.
- Permission-aware access.

### Discussion tab
- Project comments.
- Team discussion.
- Mentions.
- Attachments.

### Time tab
- Logged hours.
- Team member.
- Task.
- Start/end time.
- Billable status.
- Time reports.

### Activity tab
- Complete project history.

## Page 4.3 — Project Templates

Route: `/control/projects/templates`

Allow reusable project templates.

Template features:
- Template name.
- Description.
- Default tasks.
- Default milestones.
- Default task assignments.
- Default durations.
- Task dependencies.
- Checklist items.

Create a project from a template.

## Page 4.4 — Milestones

Route: `/control/projects/milestones`

Manage milestones across projects.

Features:
- Milestone list.
- Project association.
- Due date.
- Status.
- Completion.
- Assigned owner.
- Overdue indicators.

## Page 4.5 — Time Tracking

Route: `/control/projects/time`

Features:
- Start timer.
- Pause timer.
- Stop timer.
- Manual time entry.
- Assign time to task/project.
- Billable/non-billable hours.
- Time approval.
- Timesheet reports.
- Team utilization.

Ensure timer records remain accurate across refreshes and sessions.

---

# MODULE 05: TASK & WORK MANAGEMENT

## Page 5.1 — My Tasks

Route: `/control/tasks`

This is each user's personal work center.

Display:
- Assigned tasks.
- Tasks created by me.
- Due today.
- Upcoming.
- Overdue.
- Completed.
- Priority tasks.

### Task fields
- Task title.
- Description.
- Status.
- Priority.
- Assignee.
- Creator.
- Due date.
- Start date.
- Related project.
- Related contact.
- Related deal.
- Related company.
- Tags.
- Checklist.
- Attachments.

### Task statuses
- To Do.
- In Progress.
- In Review.
- Blocked.
- Completed.
- Cancelled.

### Features
- Create task.
- Edit task.
- Assign task.
- Reassign task.
- Set priority.
- Set deadline.
- Add subtasks.
- Add checklist.
- Add comments.
- Upload attachments.
- Add dependencies.
- Track completion.
- Mark complete.
- Duplicate task.

## Page 5.2 — Team Tasks

Route: `/control/tasks/team`

Managers can view tasks across the workspace according to permissions.

Features:
- Filter by member.
- Filter by project.
- Filter by status.
- Filter by priority.
- Filter by deadline.
- Team workload.
- Overdue task overview.
- Task completion performance.

## Page 5.3 — Task Calendar

Route: `/control/tasks/calendar`

Display tasks in:
- Month view.
- Week view.
- Day view.

Support drag-and-drop rescheduling, with database updates and validation.

## Page 5.4 — Task Board

Route: `/control/tasks/board`

Kanban board with configurable task statuses.

Support:
- Drag and drop.
- Filtering.
- Grouping.
- Task quick editing.
- Assignee visibility.
- Priority visibility.

---

# MODULE 06: CONVERSATIONS & COMMUNICATION

This should become a unified communication workspace.

Important: Build the communication architecture first. External channels must only be marked connected when their real integrations are configured.

## Page 6.1 — Conversations Inbox

Route: `/control/conversations`

### Inbox layout
- Conversation list.
- Search.
- Channel filter.
- Assigned member.
- Unread filter.
- Priority.
- Conversation status.
- Message panel.
- Contact information sidebar.

### Functions
- Open conversation.
- Send messages through connected channels.
- Assign conversation.
- Reassign conversation.
- Add internal notes.
- Mark unread.
- Mark read.
- Close conversation.
- Reopen conversation.
- Add tags.
- Set priority.
- Associate with deal.
- Associate with project.
- View contact history.

### Conversation statuses
- Open.
- Pending.
- Resolved.
- Archived.

### Channel architecture
Prepare for:
- Email.
- WhatsApp.
- Website chat.
- Facebook Messenger.
- Instagram messaging.

Build a provider abstraction so channel integrations can be added independently.

Do not simulate successful message delivery.

## Page 6.2 — Email

Route: `/control/conversations/email`

Features:
- Email account connection.
- Inbox.
- Sent.
- Drafts.
- Compose.
- Reply.
- Forward.
- Attachments.
- Email templates.
- Contact association.
- Delivery status where provider supports it.

## Page 6.3 — Website Chat

Route: `/control/conversations/live-chat`

Features:
- Website chat configuration.
- Widget appearance.
- Installation snippet.
- Visitor sessions.
- Visitor information.
- Conversation assignment.
- Offline message capture.
- Chat history.

## Page 6.4 — Communication Templates

Route: `/control/conversations/templates`

Features:
- Email templates.
- Message templates.
- Categories.
- Variables.
- Preview.
- Edit.
- Duplicate.
- Archive.

---

# MODULE 07: MARKETING & CAMPAIGNS

## Page 7.1 — Marketing Overview

Route: `/control/marketing`

Display:
- Campaign count.
- Leads generated.
- Contacts acquired.
- Campaign spend.
- Conversion.
- Revenue attribution where data supports it.

## Page 7.2 — Campaigns

Route: `/control/marketing/campaigns`

Campaign information:
- Campaign name.
- Type.
- Status.
- Start date.
- End date.
- Budget.
- Target audience.
- Channel.
- Objective.
- Description.

Features:
- Create campaign.
- Edit campaign.
- Pause campaign.
- Resume campaign.
- Archive campaign.
- Associate leads.
- Associate contacts.
- Track generated opportunities.
- Track campaign expenses.

Campaign performance should be based on actual tracked events and connected provider data.

## Page 7.3 — Content Calendar

Route: `/control/marketing/content`

Features:
- Content planning.
- Calendar.
- Post ideas.
- Draft content.
- Content status.
- Assigned creator.
- Campaign association.
- Media attachments.
- Approval workflow.
- Publishing schedule.

Statuses:
- Idea.
- Draft.
- In Review.
- Approved.
- Scheduled.
- Published.
- Failed.

Publishing requires real social platform integrations.

## Page 7.4 — Social Accounts

Route: `/control/marketing/social`

Features:
- Connected social accounts.
- Account health.
- Connection status.
- Permissions.
- Publishing capabilities.
- Account-level analytics where available.

## Page 7.5 — Marketing Audiences

Route: `/control/marketing/audiences`

Features:
- Contact audience.
- Saved segments.
- Audience filters.
- Campaign targeting.
- Export.
- Suppression lists.

Respect consent, unsubscribe and applicable privacy requirements.

## Page 7.6 — Marketing Reports

Route: `/control/marketing/reports`

Reports:
- Leads by campaign.
- Leads by source.
- Campaign conversion.
- Cost per lead.
- Campaign revenue attribution.
- Audience growth.

---

# MODULE 08: AUTOMATION ENGINE

Build a powerful rule-based automation engine BEFORE adding AI.

## Page 8.1 — Automation Overview

Route: `/control/automation`

Display:
- Total workflows.
- Active workflows.
- Paused workflows.
- Executions.
- Failed executions.
- Recent activity.

## Page 8.2 — Workflow Builder

Route: `/control/automation/workflows`

Create a visual workflow builder.

### Workflow components

TRIGGERS:
- Contact created.
- Lead created.
- Deal created.
- Deal stage changed.
- Deal won.
- Deal lost.
- Task created.
- Task completed.
- Project created.
- Project status changed.
- Invoice created.
- Invoice overdue.
- Payment received.
- Date/time scheduled.

CONDITIONS:
- Contact tag.
- Lead status.
- Deal value.
- Deal stage.
- Assigned member.
- Project status.
- Invoice status.
- Custom field values.

ACTIONS:
- Create task.
- Update contact.
- Assign owner.
- Add tag.
- Create deal.
- Update deal.
- Create project.
- Change project status.
- Send email through connected provider.
- Create notification.
- Add internal note.
- Generate invoice draft.
- Wait/delay.

### Builder functionality
- Add nodes.
- Connect nodes.
- Configure each node.
- Validate workflow.
- Save draft.
- Publish.
- Pause.
- Resume.
- Duplicate.
- Delete.
- Test with sample data.
- View execution logs.

### Execution engine requirements
- Reliable event processing.
- Idempotency.
- Retry handling.
- Execution history.
- Error details.
- Workflow versioning.
- Prevent infinite loops.
- Respect workspace permissions.
- Track action outcomes.

Do not build a workflow builder that only saves visual nodes. The workflow must actually execute through a reliable backend system.

## Page 8.3 — Workflow Templates

Route: `/control/automation/templates`

Provide reusable templates:
- New lead follow-up.
- Deal won → project creation.
- Invoice overdue notification.
- Task deadline reminder.
- New client onboarding.

Users should be able to install and customize templates.

## Page 8.4 — Execution Logs

Route: `/control/automation/logs`

Display:
- Workflow.
- Trigger.
- Execution time.
- Status.
- Completed steps.
- Failed steps.
- Error details.
- Retry action where safe.

---

# MODULE 09: FINANCE & BILLING

## Page 9.1 — Finance Overview

Route: `/control/finance`

Display:
- Total income.
- Total expenses.
- Net profit.
- Outstanding invoices.
- Paid invoices.
- Overdue invoices.
- Cash flow.
- Monthly revenue.
- Expense breakdown.

Clearly distinguish cash received from invoices issued.

## Page 9.2 — Invoices

Route: `/control/finance/invoices`

### Invoice fields
- Invoice number.
- Client.
- Company.
- Project.
- Issue date.
- Due date.
- Line items.
- Quantity.
- Unit price.
- Tax.
- Discount.
- Subtotal.
- Total.
- Paid amount.
- Outstanding amount.
- Currency.
- Notes.
- Terms.

### Invoice statuses
- Draft.
- Sent.
- Partially Paid.
- Paid.
- Overdue.
- Cancelled.

### Functions
- Create invoice.
- Edit draft.
- Duplicate.
- Generate PDF.
- Send using configured provider.
- Record payment.
- Apply partial payment.
- Track due dates.
- View payment history.
- Cancel with proper safeguards.

## Page 9.3 — Payments

Route: `/control/finance/payments`

Features:
- Record payment.
- Associate invoice.
- Associate client.
- Payment method.
- Transaction reference.
- Payment date.
- Amount.
- Currency.
- Status.
- Refund tracking.
- Payment history.

Payment methods should be configurable.

Do not claim online payment processing is available until a payment provider is connected.

## Page 9.4 — Expenses

Route: `/control/finance/expenses`

Fields:
- Expense title.
- Category.
- Amount.
- Currency.
- Date.
- Vendor.
- Payment method.
- Project association.
- Receipt attachment.
- Description.
- Created by.

Features:
- Add expense.
- Edit expense.
- Delete with permission.
- Attach receipts.
- Categorize.
- Filter.
- Export.
- Project expense tracking.

## Page 9.5 — Recurring Billing

Route: `/control/finance/recurring`

Features:
- Recurring invoice templates.
- Billing frequency.
- Start date.
- End date.
- Next billing date.
- Client.
- Amount.
- Status.
- Pause.
- Resume.
- Cancel.

Use reliable scheduled jobs and idempotency to avoid duplicate invoices.

## Page 9.6 — Financial Reports

Route: `/control/finance/reports`

Reports:
- Income statement.
- Expense report.
- Profit and loss.
- Outstanding receivables.
- Revenue by client.
- Revenue by project.
- Expense by category.
- Monthly cash flow.

Reports must use clearly documented calculations.

---

# MODULE 10: BUSINESS ANALYTICS & REPORTING

## Page 10.1 — Analytics Overview

Route: `/control/analytics`

Provide a central analytics workspace.

### Sales analytics
- Lead generation.
- Lead conversion.
- Deal win rate.
- Sales cycle.
- Revenue.
- Pipeline performance.

### Client analytics
- Client acquisition.
- Client retention.
- Client activity.
- Revenue by client.
- Outstanding balances.

### Project analytics
- Project completion.
- On-time delivery.
- Overdue projects.
- Budget utilization.
- Project profitability where supported.

### Team analytics
- Tasks completed.
- Overdue tasks.
- Workload.
- Time logged.
- Individual productivity indicators.

### Financial analytics
- Revenue.
- Expenses.
- Profit.
- Cash flow.
- Outstanding receivables.

## Page 10.2 — Custom Reports

Route: `/control/analytics/reports`

Features:
- Create report.
- Select data source.
- Select metrics.
- Configure filters.
- Configure grouping.
- Choose date range.
- Save report.
- Duplicate report.
- Export CSV.
- Export PDF where implemented.

## Page 10.3 — Scheduled Reports

Route: `/control/analytics/scheduled`

Features:
- Select report.
- Select recipients.
- Choose frequency.
- Set delivery schedule.
- Enable/disable.
- View delivery history.

Requires a configured email provider and reliable scheduler.

---

# MODULE 11: TEAM & ORGANIZATION

## Page 11.1 — Team Members

Route: `/control/team`

Features:
- Invite member.
- Resend invitation.
- Cancel invitation.
- Remove member.
- Change role.
- Assign department.
- View member profile.
- View workload.
- View activity.

### Suggested roles
- Owner.
- Admin.
- Manager.
- Sales.
- Project Manager.
- Employee.
- Finance.
- Viewer.

Roles should be supported by granular permissions, not merely hidden UI elements.

## Page 11.2 — Roles & Permissions

Route: `/control/team/roles`

Build a permission management system.

Permission categories:
- CRM.
- Sales.
- Projects.
- Tasks.
- Conversations.
- Marketing.
- Automation.
- Finance.
- Analytics.
- Team.
- Settings.

Permission actions:
- View.
- Create.
- Edit.
- Delete.
- Export.
- Manage.
- Approve.

Support workspace-level roles and, where appropriate, resource-level restrictions.

Validate permissions on the server for every protected operation.

## Page 11.3 — Departments

Route: `/control/team/departments`

Features:
- Create department.
- Edit department;
