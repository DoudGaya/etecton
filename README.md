# E-Tecton

Construction ERP for one company, one project and multiple sites, deployed at https://etecton.vercel.app. Neutral light/dark themes and responsive field forms.

## Simpler everyday workflows

All 23 record modules now start with their essential inputs. Extra references, accounting links and specialist settings are available under **More details** when needed. Daily tools are prominent in navigation; **More tools** includes a screen finder. Settings, team permissions and reports use the same progressive disclosure. Existing stored fields remain available in record details and are preserved when editing a shorter form.

The app is installable from the sidebar or Settings on a supported browser over HTTPS (localhost works for previews). On iPhone or iPad, use Safari's Share menu and **Add to Home Screen**. Updates wait for the user to choose **Update now**. Installation and offline capture are separate: enable offline capture only on a trusted device to prepare daily-work, stock and attendance drafts. Other workflows require a server connection.

See [simplified workspace coverage](docs/SIMPLIFIED-WORKSPACE.md) for the screens, preservation rules and validation scope.

## Technology

Next.js 16.5.2 App Router, React 19.3.1, TypeScript, Tailwind CSS and custom UI components. Server route handlers enforce permissions and business rules. Turso/libSQL provides the persistent production database; local development uses SQLite. Attachments are stored privately in the database, up to 3 MB each. Authentication uses salted scrypt password hashes, hashed HTTP-only sessions, encrypted authenticator secrets and one-use MFA recovery codes. Vercel hosts the app and scheduled jobs. Resend is the optional email provider. PDF exports use pdf-lib with an embedded Geist font; Excel and CSV exports are generated on the server.

## Modules and controls

| Area | Behavior |
| --- | --- |
| Company/project/sites | Setup, budget, schedule, sites/work fronts, lifecycle and closeout checklist |
| RBAC | Nine roles, granular module actions, site scopes, member deactivation, temporary passwords, separate salary access |
| BOQ/progress | Manual and CSV/XLSX draft import, retained source files, reviewed baseline changes, approved quantity reconciliation, dated targets, planned/actual and production forecast |
| Daily reports | Multi-line production, shifts/sections, crew, weather, materials, equipment, blockers, evidence, review and correction |
| Expenses/advances | Simple daily expense entry: date, description and amount; multiple items with automatic totals; optional payee/category/payment details. Existing accounting links and receipts remain in historical records. Cash advances retain their separate ledger. |
| Budgets/procurement | Reviewed allocations, actual/paid/remaining and outstanding commitments, suppliers, purchase requests/orders and linked delivery receipts |
| Materials/stores | Base/conversion units, multiple stores, receipts/issues/returns/transfers/adjustments/damage, base-unit balances, negative-stock controls, batches and expiry |
| Inventory controls | Physical counts with stale-count detection and approved reconciliation, Standard/FIFO/weighted average valuation, aging, reorder and consumption-versus-production norms |
| People | Approved staff profiles and changes, effective-dated rates, portraits, QR card/tag PDFs, bulk generation, disable/reissue and assignment transfers |
| Attendance | Supervisor QR in/out capture, duplicate protection, shifts/grace policy, regular/overtime hours, attendance review and corrections |
| Payroll | Approved attendance and adjustments, historical rates, daily/hourly/monthly/piece/crew calculations, paid leave/rest policy, missing-timesheet validation, payment locks and individual payslips |
| Equipment | Register, ownership/hire, operator, status, service dates, site assignments and reviewed transfers |
| Documents/tasks | Reviewed document revision chains, authorized files, viewer sharing, assigned tasks, due dates and completion history |
| Approvals | Creator separation, amount limits, MFA option, sequential/parallel routes by module/site/category/amount, frozen reviewer snapshots, audited route restarts and high-value director review |
| Audit/corrections | Actor/time, old/new values, versions, comments, immutable approved transactions, reversal reasons and replacement links |
| Reports/analytics | Filtered native PDF/XLSX/CSV, quantity/cost/stock/workforce views with source tables, persisted background report jobs and permission rechecks on download |
| Notifications | In-app review updates and deduplicated daily reminders; optional per-member email digest |
| Offline | Trusted-device PWA startup, daily report/stock/attendance drafts, IndexedDB attachments, explicit safe sync, duplicate-safe creates/uploads and stale-edit comparison |

Approval and payment are separate. The app records payment references; it does not initiate bank transfers. Approved reports drive progress, approved movements drive stock, and approved attendance drives payroll. Baseline/staff revisions take effect only after review. Project closing requires checklist completion and resolution of submitted records, unpaid expenses/payroll and outstanding advances.

For the PRD example, 1,000 / 15,734 x 100 is 6.355662...%, displayed as **6.36%** with standard rounding; remaining quantity is **14,734 m**.

## Run and verify

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

Open http://localhost:3000. Local development creates `data/etecton.sqlite` unless Turso is configured. The first workspace may be created with optional illustrative sample data. There are no hardcoded application login credentials. Existing production test accounts are retained in the live database.

The business suite covers approval separation/routes, site isolation, progress arithmetic, financial payment states, immutable records, optimistic conflicts, transfers, stock units/valuation/counts, effective rates and payroll locks, staff/document revisions, QR attendance, safe list queries, PDF exports, report jobs and closed-project controls. Browser verification covers all new module pages, mobile width, PDF/XLSX downloads, report jobs, anonymous access rejection and offline cold reload/forms.

## Deployment and operating scope

See [deployment and recovery](docs/DEPLOYMENT.md) and [release acceptance](docs/COMPLETION.md). Keep production Turso credentials separate from development and preview deployments. The bootstrap token protects first-run setup only; an initialized workspace uses normal account login.

This release implements the single-company/single-project scope requested by the owner. Multi-company subscriptions, multiple project workspaces, statutory accounting, bank reconciliation/remittances, biometric devices, CPM scheduling, GIS, autonomous OCR posting, equipment maintenance work orders and external accounting/payment/WhatsApp/SMS integrations remain outside this release. Equipment service dates and reminders are included.

Email requires a Resend API key and verified sender. In-app reminders run without email configuration. Job downloads expire after seven days; stalled jobs retry through authenticated polling and the daily cron. Individual attachments and generated report files are capped at 3 MB and 15 MB respectively. Offline access must be enabled on a trusted device; server authorization is checked again during sync. Dashboard snapshots load authorized records for this initial project; module lists are database-paginated. Expansion requires load testing and a broader data-loading strategy.

Approved ledgers are retained. The retention setting documents company policy and never silently purges records. Database-native backups and a restore drill are operational launch requirements; the JSON portability export excludes credentials and binary attachments.
