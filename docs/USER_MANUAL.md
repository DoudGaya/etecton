# E-Tecton Site ERP — User Manual & Operational Tutorial

Welcome to **E-Tecton**, a role-based construction site ERP built for managing one company, one project, and multiple work fronts/sites from mobilization through project closeout.

This manual explains **every section of the platform**, **how roles work**, and **step-by-step tutorials** for daily operations.

---

## Table of Contents

1. [Core Principles & Control Rules](#1-core-principles--control-rules)
2. [Getting Started & Account Security](#2-getting-started--account-security)
3. [Roles & Permissions Guide](#3-roles--permissions-guide)
4. [Section-by-Section Reference](#4-section-by-section-reference)
   - [4.1 Workspace Group](#41-workspace-group)
   - [4.2 Finance Group](#42-finance-group)
   - [4.3 Resources Group](#43-resources-group)
   - [4.4 People Group](#44-people-group)
   - [4.5 Management, Analytics & Administration](#45-management-analytics--administration)
5. [End-to-End Operational Tutorials](#5-end-to-end-operational-tutorials)
6. [Offline Field Capture (PWA)](#6-offline-field-capture-pwa)
7. [Troubleshooting & Common Guardrails](#7-troubleshooting--common-guardrails)

---

## 1. Core Principles & Control Rules

Before using E-Tecton, every team member should understand five built-in rules enforced by the server:

1. **Approved records drive official numbers**: Drafts and submitted records are tracked separately. Only **Approved** daily reports update project progress, only **Approved** stock movements change stock balances, and only **Approved** attendance feeds into payroll.
2. **Approval and Payment are separate**: Approving an expense, advance, or payroll run does **not** mark it paid. A Finance Officer (or Admin) must record payment separately with a payment reference. E-Tecton records payment references and does not initiate bank transfers.
3. **Creator and Approver separation**: By default, you cannot approve a record you created. A different authorized reviewer must approve it (an Admin can enable a logged small-team exception in Settings if necessary).
4. **Approved records are immutable**: Once a financial, progress, stock, or payroll record is approved or paid, it cannot be edited or hard-deleted. To fix an error, **Reverse** the record with a reason and create a replacement linked to the reversed record.
5. **Site scoping & salary segregation**: Users assigned to specific sites only see and act on records for those sites. Salary rates, payroll runs, and payslips are strictly restricted to authorized roles (`Admin`, `HR officer`, `Finance officer`, `Director`).

---

## 2. Getting Started & Account Security

### Signing In
1. Open the app (`https://etecton.vercel.app` or `http://localhost:3000`).
2. Enter your email and password.
3. If your account was created with a **temporary password**, you must set a new password (minimum 12 characters) in **Settings** before creating or approving records.

### Enabling Two-Factor Authentication (MFA)
1. Go to **Settings** (`/settings`) → **Two-factor authentication**.
2. Scan the QR code with an authenticator app (Google Authenticator, Authy, 1Password, etc.) and enter the 6-digit verification code.
3. **Save the one-use recovery codes** shown immediately after enrollment. Each recovery code can be used once at login if you lose your phone.
4. Admins can require MFA for all approvals in **Settings**.

### First-Time Workspace Configuration (Admin)
On a clean workspace, an **Admin** should configure these items first:
1. **Settings (`/settings`)**: Set company name, project name, contract reference, client, location, contract budget (₦), start/end dates, standard approval threshold, and high-value director threshold.
2. **Users (`/users`)**: Add team members, assign roles, optionally restrict members to specific sites, and set custom approval limits if needed.
3. **Operations Policies (`/operations`)**: Choose stock valuation method (`Standard`, `Weighted average`, or `FIFO`), payroll shift/work-week rules, custom cost categories, and custom sequential/parallel approval routes.
4. **Sites (`/sites`)**: Create your project's sites / work fronts (e.g., *Section A*, *Main Compound*).

---

## 3. Roles & Permissions Guide

E-Tecton includes **9 built-in roles**. Admins can also apply per-user permission overrides and site restrictions in **Users**.

| Role | Primary Responsibilities | Approval & Special Access |
| --- | --- | --- |
| **Admin** | Full system administration, workspace settings, users, policies, and all modules | Unlimited approval limit; full salary & export access |
| **Project manager** | Manages sites, BOQ, daily reports, targets, procurement, equipment, documents, and tasks | Approves operational records up to threshold; **no** payroll payment/edit access |
| **Site engineer** | Captures daily reports, site expenses/advances, stock movements/counts, attendance, purchase requests, and site documents | Submit-only on most modules (no self-approval) |
| **Quantity surveyor** | Maintains BOQ baselines/revisions, production targets, usage norms, budgets, and documents | Approves daily reports, BOQ, targets, norms, and documents |
| **Storekeeper** | Maintains inventory catalog, stores, stock movements, stock counts, suppliers, and purchase requests/orders | Cannot approve own stock adjustments |
| **Finance officer** | Manages expenses, budgets, vendors, cash advances, procurement, purchase requests, and payroll adjustments | Records **Paid** status with payment references on approved expenses, advances, and payroll |
| **HR officer** | Manages staff profiles, rates, portraits, QR ID cards, attendance, payroll preparation, and resource transfers | Full salary access; prepares/submits payroll (Finance pays) |
| **Director** | Executive oversight and high-value approvals across all modules | Unlimited approval limit; high-value second-reviewer gate; read/approve/export only |
| **Viewer** | Read-only stakeholder, client, or auditor | Views/exports approved sites, BOQ, daily reports, and explicitly shared documents |

---

## 4. Section-by-Section Reference

### 4.1 Workspace Group

#### **Overview (`/`)**
- **Purpose**: Executive landing dashboard summarizing project health.
- **What it shows**: Contract budget vs. approved actual vs. paid spend, overall BOQ completion %, remaining work, pending approvals count, low-stock alerts, recent activity, and quick navigation.

#### **Sites & Work Fronts (`/sites`)**
- **Purpose**: Defines physical locations, corridors, or work fronts within the project.
- **Fields**: Site name, address/location, site lead, section/chainage, opening date, operational status (`Active`, `Planned`, `On hold`, `Completed`).
- **Tip**: Create at least one site before entering BOQ items, daily reports, stock, or staff assignments.

#### **BOQ & Work Items (`/boq`)**
- **Purpose**: Your contracted Bill of Quantities — the baseline against which all physical progress is measured.
- **Key Features**:
  - **Manual entry** or **Bulk CSV/XLSX import** (up to 300 rows per file, max 3 MB). Imported source spreadsheets are retained as attachments on the first created item.
  - **Baseline Revisions**: Editing an approved BOQ item's target quantity or rate creates a reviewed revision; the baseline only updates after approval.
  - **Units supported**: `m`, `m²`, `m³`, `kg`, `tonnes`, `bags`, `units`, `hours`, `days`.

#### **Daily Reports (`/daily-reports`)**
- **Purpose**: Field summary of work executed on a site for a given date and shift (`Day` / `Night`).
- **Key Features**:
  - **Multi-line production**: Record quantities against one or more approved BOQ work items with chainage/section tags.
  - **Field context**: Weather, crew summary, equipment used, blockers/delays, safety notes, and photo/PDF evidence (up to 3 MB per file).
  - **Overrun protection**: Splitting quantities across multiple lines cannot hide a BOQ target overrun; overruns are flagged and require justification.

#### **Progress & Delivery (`/progress`)**
- **Purpose**: Visualizes physical delivery computed strictly from approved daily reports vs. approved BOQ targets.
- **Metrics**:
  - **Approved actual to date**: Sum of approved daily quantities.
  - **Remaining quantity**: Target − actual (overruns are explicitly flagged, never hidden).
  - **Completion %**: $\text{Actual} \div \text{Target} \times 100$ (standard 2-decimal rounding; e.g., $1{,}000 / 15{,}734 = 6.36\%$).
  - **Planned vs. Actual & Forecast**: Compares actual cumulative progress against dated production targets (or linear schedule) and estimates finish dates from recent run rate.

#### **Production Targets (`/targets`)**
- **Purpose**: Sets dated milestone targets for BOQ work items.
- **Behavior**: Once approved, dated targets replace the default linear schedule in Progress charts and are capped so they cannot exceed the approved BOQ target.

#### **Tasks & Follow-ups (`/tasks`)**
- **Purpose**: Tracks site actions, snags, and follow-ups with an assigned team member, due date, priority (`Normal`, `High`, `Urgent`), and status (`Open`, `In progress`, `Completed`).

---

### 4.2 Finance Group

#### **Expenses (`/expenses`)**
- **Purpose**: Captures site and project costs (materials, labor, fuel, transport, equipment, subcontractors, or custom company categories).
- **Workflow**: `Draft` → `Submitted` → `Approved` (or `Rejected`) → `Paid` (with mandatory payment reference).
- **Traceability**: Optionally link expenses to a BOQ work item or purchase order, and attach receipt photos/PDFs.

#### **Budgets & Cost Codes (`/budgets`)**
- **Purpose**: Allocates approved budget ceilings by cost category, cost code, and site.
- **Tracking**: Compares approved budget against committed POs, approved actual spend, paid actual spend, and remaining budget.

#### **Suppliers & Vendors (`/vendors`)**
- **Purpose**: Central directory of material suppliers, plant hire companies, and subcontractors referenced across procurement and expenses.

#### **Cash Advances (`/advances`)**
- **Purpose**: Tracks cash issued to site staff/custodians and subsequent retirements (receipts/settlements).
- **Controls**: Prevents over-retiring beyond the amount issued, prevents duplicate payment, and tracks outstanding unretired balances (which must be cleared before project closeout).

#### **Procurement (`/procurement`)**
- **Purpose**: Manages Purchase Orders (POs) issued to suppliers, creating cost commitments against budgets.
- **Integration**: Approved POs link to delivery receipts and stock receipts so ordered quantities reconcile against delivered materials and invoiced expenses.

#### **Purchase Requests (`/requests`)**
- **Purpose**: Allows site engineers and storekeepers to formally request materials or services with estimated cost and required-by date before a PO is raised.

---

### 4.3 Resources Group

#### **Inventory (`/inventory`)**
- **Purpose**: Master catalog of construction materials (e.g., cement, sand, rebar, diesel).
- **Fields**: Item code, name, category, base unit, optional conversion units (e.g., *1 tonne = 20 bags*), reorder level, standard unit cost, preferred supplier, and optional usage norm.

#### **Stock Movements (`/stock`)**
- **Purpose**: The auditable ledger that drives all stock balances.
- **Transaction Types**: `Receipt`, `Issue`, `Return`, `Transfer` (inter-site/store), `Adjustment`, `Damage / loss`.
- **Controls**:
  - Automatically converts entry units into the material's **base unit**.
  - **Blocks negative stock** by default.
  - Supports optional batch/lot numbers and expiry dates.
  - Inter-site transfers reconcile both origin and destination balances atomically.

#### **Stores & Locations (`/stores`)**
- **Purpose**: Defines physical warehouses, laydown yards, or site stores linked to sites so stock can be tracked per store as well as per site.

#### **Stock Counts (`/stock-counts`)**
- **Purpose**: Physical inventory verification.
- **Controls**: Compares counted quantity against system balance, detects **stale counts** if stock moved after the count date, and posts approved reconciliation adjustments.

#### **Usage Norms (`/norms`)**
- **Purpose**: Defines expected material consumption per unit of BOQ output (e.g., bags of cement per meter of drain). Analytics compares actual issued materials against approved production and flags variances for investigation.

#### **Resource Transfers (`/resource-transfers`)**
- **Purpose**: Formally moves **Staff** or **Equipment** from one site to another with approval, preserving full assignment history and supporting audited reversal.

#### **Equipment & Plant (`/equipment`)**
- **Purpose**: Register of owned and hired machinery/vehicles (operator, status, site assignment, next service date). Upcoming/overdue service dates trigger automated reminders.

---

### 4.4 People Group

#### **Staff & ID Cards (`/staff`)**
- **Purpose**: Workforce directory, effective-dated pay rates, portraits, and QR ID management.
- **Key Features**:
  - **Reviewed Revisions**: Updating a staff member's rate or assignment goes through approval; historical effective dates ensure backdated changes never alter already-approved payroll.
  - **Portraits**: Upload PNG/JPEG portraits (validated by file signature).
  - **QR ID Cards & Tags**: Generate individual or bulk printable PDF ID cards/tags. Each QR embeds an opaque 48-character token pointing to `/verify/[token]` — **never** salary or private contact details.
  - **Lost ID Control**: Immediately disable or reissue a staff member's QR token; old QR codes stop resolving immediately.

#### **Attendance (`/attendance`)**
- **Purpose**: Daily workforce attendance (`Present`, `Absent`, `Half-day`, `Leave`, `Rest day`, `Overtime`, `Off-site`).
- **Supervisor QR Scan**: When a supervisor scans a worker's QR ID card with a phone camera, `/verify/[token]` displays the worker's verified status and **Check in / Check out** buttons. Scans create duplicate-safe attendance drafts for supervisor review and approval.

#### **Payroll (`/payroll`)**
- **Purpose**: Calculates period pay from **approved** attendance, effective-dated staff rates, and **approved** payroll adjustments.
- **Supported Pay Bases**: Daily wage, hourly rate, monthly salary, piece/task rate, and subcontract crew amount.
- **Controls**:
  - Validates missing timesheets (when strict attendance is enabled).
  - Prevents reusing already-paid attendance in another payroll run.
  - Locks approved/paid runs; generates individual printable **Payslips**.

#### **Payroll Adjustments (`/payroll-adjustments`)**
- **Purpose**: Captures reviewed **Allowances**, **Deductions**, and **Advance repayments** linked to staff members. Approved adjustments are automatically pulled into the next payroll run once and then locked.

---

### 4.5 Management, Analytics & Administration

#### **Approval Inbox (`/approvals`)**
- **Purpose**: Centralized queue of all records currently awaiting **your** review based on your role, site scope, approval limit, and active sequential/parallel approval routes.
- **Actions**: Approve (with optional comment + MFA code if required) or Return/Reject with mandatory reason.

#### **Documents (`/documents`)**
- **Purpose**: Controlled project document library (drawings, permits, contracts, reports) with **revision chains** (uploading a new approved revision supersedes the previous version while preserving history) and optional **Viewer sharing**.

#### **Reports & Exports (`/reports`)**
- **Purpose**: Filterable exports in **PDF** (native vector PDF with embedded Geist font), **Excel (`.xlsx`)**, and **CSV**.
- **Background Report Jobs**: Large exports run asynchronously in the background, retain permission re-checks at download time, and remain downloadable for 7 days.

#### **Operational Analytics (`/analytics`)**
- **Purpose**: Cross-module reconciliation views covering Delivery/Progress, Cost/Budget, Inventory/Valuation, and Workforce/Payroll — each backed by drill-through source tables respecting your site and salary permissions.

#### **Operations Policies (`/operations`)** — *Admin*
- **Approval Routes**: Build custom multi-step (`any` = parallel/first reviewer, `all` = all listed reviewers) routes filtered by module, site, category, and min/max amount. Reviewer snapshots are frozen at submission time.
- **Stock Valuation**: Switch between `Standard`, `Weighted average`, and `FIFO`.
- **Payroll & Attendance Policy**: Configure standard daily hours, work week, shift start time, late grace minutes, paid leave/rest-day factors, and strict attendance enforcement.
- **Reminders**: Toggle daily automated reminders (pending approvals, low stock, overdue reports, project dates, equipment service, payroll close).
- **Project Lifecycle & Closeout**: Manage the 5-item closeout checklist and transition project status (`Active`, `On hold`, `Completed`, `Archived`). Closing a project requires completing the checklist and resolving all submitted records, unpaid expenses/payroll, and outstanding advances.

#### **Audit Log (`/audit`)**
- **Purpose**: Immutable chronological record of every material action — showing actor, timestamp, module, record reference, and old/new field values.

#### **Notifications (`/notifications`)**
- **Purpose**: In-app feed of review decisions, returned submissions, and daily operational reminders. Members can opt into daily email digests in **Settings** (when Resend email is configured).

#### **Users & Team (`/users`)** — *Admin*
- **Purpose**: Create accounts (generates a one-time temporary password), assign roles, restrict site scopes, customize granular module permissions, set individual approval limits, reset passwords, or deactivate departing staff.

#### **Settings (`/settings`)**
- **Purpose**: Workspace profile (Admin), personal password change, MFA enrollment/recovery codes, email digest opt-in, light/dark theme toggle, **Offline Capture** device toggle, and JSON portability export.

---

## 5. End-to-End Operational Tutorials

### Tutorial A: Recording & Verifying Daily Site Progress
1. **Admin / PM** creates a site in **Sites** (e.g., *Section A*).
2. **Quantity Surveyor** creates or imports a BOQ item in **BOQ & work items** (e.g., *IBD Installation — 15,734 m*) and submits it.
3. **PM or Director** opens **Approvals** and approves the BOQ baseline.
4. **Site Engineer** opens **Daily reports** → *New daily report*, selects *Section A*, adds a production line (*IBD Installation — 1,000 m*), attaches a site photo, and clicks **Submit**.
5. **Quantity Surveyor or PM** opens **Approvals**, reviews the report and photo, and clicks **Approve**.
6. Open **Progress** — the dashboard immediately displays **1,000 m complete**, **14,734 m remaining**, and **6.36% complete**.

### Tutorial B: Expense Approval & Payment
1. **Site Engineer** opens **Expenses** → *New expense*, enters category, vendor, amount, attaches receipt, and clicks **Submit**.
2. **PM or Finance Officer** (someone other than the creator) approves it in **Approvals**. *(If the amount exceeds the director threshold, a Director/Admin must also review it.)*
3. **Finance Officer** opens the approved expense, clicks **Mark as paid**, and enters the bank/cash **Payment reference**. The expense locks as **Paid**.

### Tutorial C: Stock Receipt, Site Issue & Physical Count
1. **Storekeeper** adds a material in **Inventory** (e.g., *Portland Cement*, base unit `bags`, reorder level `120`) and a warehouse in **Stores**.
2. **Storekeeper** records a `Receipt` in **Stock movements** (e.g., `600 bags`) and submits it; **PM** approves it.
3. **Site Engineer** or **Storekeeper** records an `Issue` (e.g., `150 bags`) linked to a site and BOQ work item; reviewer approves it. Balance updates to `450 bags`.
4. Periodically, **Storekeeper** logs a physical count in **Stock counts**; once approved, any variance is reconciled with a full audit trail.

### Tutorial D: Staff QR ID, Attendance & Payroll
1. **HR Officer** creates a staff profile in **Staff & ID cards** with pay basis/rate and uploads a portrait; **PM/Admin** approves it.
2. **HR Officer** clicks **Print ID Card** (or bulk PDF) and hands the laminated QR card to the worker.
3. On site, **Site Engineer** scans the worker's QR code with a phone camera, opens the verification page, and taps **Check in** (and later **Check out**).
4. **Site Engineer / HR** reviews and approves the attendance drafts in **Attendance**.
5. **HR Officer** creates a **Payroll** run for the period, verifies calculated pay + approved **Payroll adjustments**, and submits it.
6. **Director / Admin** approves the payroll run; **Finance Officer** marks it **Paid** with a payment reference; **HR Officer** downloads individual **Payslips**.

### Tutorial E: Correcting an Approved Record
1. Open the approved record (Daily Report, Expense, Stock Movement, or Payroll).
2. Click **Reverse**, enter a clear **Reversal reason**, and confirm.
3. Create a new record with the corrected figures and select the reversed record in the **Correction of reversed record** field, then submit for normal approval.

---

## 6. Offline Field Capture (PWA)

Field teams working in low-connectivity areas can capture records offline on a **trusted personal device**:

1. **Enable while online**: Sign in, go to **Settings** (or the offline banner), and click **Enable offline capture**. This caches the `/offline` app shell and minimal reference data (sites, approved BOQ, inventory, stores, and basic staff list — never salaries or audit logs).
2. **Capture while offline**: Open `/offline` (or navigate while disconnected) to create queued drafts for **Daily reports**, **Stock movements**, or **Attendance**, including photo attachments stored locally in IndexedDB.
3. **Sync safely when reconnected**: Click **Sync drafts**. E-Tecton uses idempotency keys so retries never create duplicates, re-checks your server permissions, and displays a **side-by-side conflict resolver** if someone updated the underlying record while you were offline.
4. **Shared devices**: Never leave offline capture enabled on a shared device — disable/forget offline data in **Settings** before signing out.

---

## 7. Troubleshooting & Common Guardrails

| Message / Situation | Cause & Resolution |
| --- | --- |
| *"A different person must approve this record"* | Creator/approver separation is active. Ask another authorized reviewer to approve it. |
| *"This amount exceeds your approval limit"* | The record value is above your personal/workspace approval threshold. Route to a **Director** or **Admin**. |
| *"Enable two-factor authentication before approving"* | Workspace settings require MFA for approvals. Enroll an authenticator in **Settings**. |
| *"Negative stock is not allowed"* | The requested issue/transfer exceeds current approved on-hand stock at that site/store. Record and approve a receipt first. |
| *"Change your temporary password first"* | New accounts must set a permanent password (12+ chars) before creating/approving records. |
| *"This project is closed"* | Project status is `Completed` or `Archived`. Re-open in **Operations policies** (Admin) if further entries are authorized. |
| *File upload rejected* | Files must be **under 3 MB** and one of: `PDF`, `PNG`, `JPEG`, `WEBP`, `CSV`, or `XLSX` (portraits must be valid PNG/JPEG). |
| *Lost MFA authenticator* | Use one of your saved one-use recovery codes at login, or contact a database administrator for an audited MFA reset. |
