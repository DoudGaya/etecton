# Single-project release acceptance

Scope: one company, one project, multiple sites. The owner's request defers multi-company and multi-project expansion. Existing production workspace records and administrator/director accounts are preserved.

## Completed workflows

- Sites, BOQ baselines and reviewed revisions; approved daily production and dated targets; quantities, remaining work and forecast.
- Expense approval separate from payment; advances and retirements; custom cost categories; budgets, suppliers, requests, orders, delivery receipts and cost commitments.
- Stores, unit conversion, stock balances, transfers, FIFO/weighted average/standard valuation, batches/expiry, usage norms and physical count reconciliation.
- Approved staff changes, historical rates, site transfers, portraits and QR ID cards/tags; supervisor QR attendance; approved payroll adjustments, pay rules, payslips, approval/payment locks.
- Reviewed document supersession and assigned tasks.
- Configurable sequential/parallel approval steps, reviewer snapshots, limits, creator separation, MFA, one-use recovery codes, audited restart and reversals.
- Native PDF, CSV and Excel exports; persisted background reports; server pagination; in-app reminders and optional email digests.
- Trusted-device offline startup and forms, attachment queue, duplicate-safe retries and explicit stale-edit comparison.
- Project closeout checks and retained ledgers.

## Verification

Automated business tests exercise authorized/unauthorized actions, site scoping, creator separation, default/custom approval routing, the PRD arithmetic example, immutable approved records, optimistic versions, advance caps, stock conversion/transfer/count/valuation reconciliation, payroll history and locks, staff/document revisions, QR duplicates, safe list search, PDF generation, persisted report generation, bulk import atomicity, custom categories, reminder deduplication and closed-project rejection.

Production-mode browser checks cover all new module pages, mobile width, native PDF/Excel downloads, background report completion, unauthenticated API rejection and a cold offline reload with field forms. Generated PDFs are rendered and visually inspected. Type checking, lint, production build and dependency audit are run before release.

The PRD's 1,000 / 15,734 percentage is displayed as 6.36% using standard rounding. The remaining 14,734 m matches the source arithmetic.

## Operating boundaries

Email delivery needs a Resend API key and verified sender. In-app reminders work through the daily Vercel cron without email. Reports expire after seven days; queued/stalled reports can retry through authenticated polling and cron. Files are limited to 3 MB each; generated reports to 15 MB.

Offline capture must be enabled while connected on a trusted device. Cache contents are reduced to field-capture reference data; server permissions and record versions are checked again during sync. Offline access is a device capability, not a replacement for authentication.

Database backups, restore drills, monitoring and the company's retention/service policy remain operational responsibilities. Retention settings do not automatically purge approved ledgers. The JSON portability export is not a complete backup of attachments or credentials.

Later integrations and broader platform scope remain separate: multi-company subscriptions/project switching, statutory accounting/tax filing, bank/remittance integrations, biometric devices, CPM, GIS, maintenance work orders and WhatsApp/SMS. See README for the implemented scope and DEPLOYMENT.md for recovery.
