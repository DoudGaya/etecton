# Simplified E-Tecton workspace

The application now opens each workflow with the inputs needed for daily work. Extra references and specialist settings are grouped under **More details**. This is an application update, not a database cleanup or data migration.

## Screen coverage

| Record screen           | Main entry fields                                  | Additional behavior                                                                            |
| ----------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Sites                   | Name, location                                     | Supervisor, start date and status in details                                                   |
| Work items              | Work, unit, target quantity, unit rate             | Automatic code; initial project dates; reviewed baseline revisions retained                    |
| Daily work              | Date, description, completed work and quantities   | Shift, weather, location and supporting file available when needed                             |
| Expenses                | Date, site, description, amount                    | Multiple items, automatic total; optional payee, category, method and note                     |
| Cash advances           | Date, custodian, purpose, amount                   | Existing advance ledger and retirement links retained                                          |
| Material list           | Material name, base unit                           | Automatic code; optional pricing, reorder level and conversion units                           |
| Materials & stock       | Date, material, movement, quantity, store          | Transfer destinations appear for transfers; stock validations retained                         |
| Staff                   | Name, trade, phone, pay basis, rate                | Automatic staff number; employment details and portrait available; salary permissions retained |
| Attendance              | Site, person, date, attendance, hours              | QR capture, overtime, duplicate protection and review retained                                 |
| Payroll                 | Pay period, scheduled salary-month days            | Payroll calculation uses approved attendance; specialist adjustments in details                |
| Orders                  | Date, supplier, description, amount                | Budget/work links, delivery details and files available when needed                            |
| Equipment               | Name, ownership                                    | Hire rate appears for hired equipment; other details expandable                                |
| Documents               | Title, category, description/file                  | Revisions and sharing controls retained; new version requires a revision label                 |
| Budgets                 | Budget line, allocation                            | Automatic code; revisions still require review and a reason                                    |
| Suppliers               | Name, phone                                        | Automatic code; contact and category optional                                                  |
| Stores                  | Name, location                                     | Site context and optional supervisor                                                           |
| Stock counts            | Date, material, store, counted quantity            | Variance and stale-count controls retained                                                     |
| Material standards      | Name, material, work item, quantity                | Description and tolerance in details                                                           |
| Work targets            | Date, work item, quantity                          | Optional notes and site context                                                                |
| Payroll adjustments     | Date, person, type, amount, reason                 | Advance selector shown for advance repayments                                                  |
| Move people & equipment | Date, resource type, person/equipment, destination | Only the relevant resource selector is shown                                                   |
| Tasks                   | Task, assignee, due date                           | Normal/open defaults; priority, status and description expandable                              |
| Purchase requests       | Date, item, quantity, estimate                     | Optional category, required-by date, description and file                                      |

Site selection is retained wherever site ownership matters. Required business validations, approval separation, record locks and role permissions still apply. Some records do not need an approval; reviewable records offer **Save record** and, for authorized users, **Save & send for review**.

## Shared screens

- Daily tools are visible in navigation. Specialist modules are grouped under searchable **More tools**.
- Phone navigation provides Home, Work, Expenses, Attendance and More, according to the user's access.
- Tables show the most useful columns first. Full stored information remains in record details and authorized exports.
- Record details show core values first and retain stored references under **More details**.
- Reversed records provide a contextual **Create corrected record** action instead of presenting a correction selector on every new form.
- Reports start with one report selector, one format selector and **Generate report**. Optional quick downloads and portability tools remain available.
- Settings start with company, project and location. Project dates, budgets, references and administrator controls are expandable.
- Member forms keep identity, role and site access visible. Custom permission overrides are expandable.
- Administration uses shorter tab names and expandable approval-route conditions. Overview, progress, analytics, approvals, audit and notification screens remain connected to their existing source records.

## Existing data

No production database was modified by this implementation or its tests. No stored columns, record attributes, audit history or attachments were deleted. Shorter updates merge with saved data, so omitted historical fields remain unchanged. Historical links remain readable. Intentional changes to an editable value still update that value normally.

Defaults apply during creation, not when an old field is missing from a partial update. Unobserved weather, recipients, delivery dates and service dates are left unset. Approved transactions remain locked; approved baseline/staff revisions follow their existing reviewed revision workflows.

Original source files were backed up before edits under the local audit-tools/etecton-all-screens directory. This is a source backup, not a substitute for the normal production database backup process.

## Install and offline use

1. Open the deployed HTTPS website in a supported browser and sign in.
2. Select **Install E-Tecton** in the sidebar or Settings. The app uses the browser's installer when available and otherwise shows installation instructions.
3. On iPhone/iPad, use Safari's Share menu and **Add to Home Screen**. On supported Android and desktop browsers, use **Install app** or **Add to home screen**.
4. The installed app opens in its own standalone window. Installation does not grant additional permissions.
5. To prepare field capture, open **Offline drafts**, select **Enable this device**, and wait for completion while connected. Enable it only on a trusted device.
6. The offline screen supports daily-work, stock and attendance drafts. Drafts survive refresh and are sent for review only after a successful authorized sync. Other modules need a server connection.
7. A new app version waits until the user chooses **Update app**. The app asks users to save unfinished work and blocks an update while a record dialog is open.

The shared service-worker cache contains public offline startup files, app icons and framework static files. It does not cache API responses, signed-in page HTML, print pages or private verification routes. The trusted-device field directory and pending drafts use the existing separate local storage mechanism. A worker cannot finish installing if a required offline script or stylesheet is unavailable.

## Verification completed

- Production build and TypeScript validation: passed.
- Full ESLint check: passed.
- Automated tests: **58 passed**, including real create/update workflows across all 23 modules, historical-field preservation, approval locks, stock/payroll rules, PWA assets, cache exclusions and controlled updates.
- Browser checks: all 23 record entry screens plus Settings, Team, Reports, Administration, Insights, Approvals, Progress, Audit and Notifications loaded successfully.
- Conditional browser checks: hired equipment rate and stock-transfer destination fields appear at the appropriate time.
- Report check: generated and downloaded an expense CSV through the new report form.
- Phone check: 390 × 844 expense entry; inputs, controls and form boundaries fit the viewport.
- Offline check: stopped the local server, refreshed the cached field screen, saved attendance, and refreshed again to confirm persistence. After reconnecting, duplicate attendance was rejected without losing the draft. Editing the queued draft resolved the error, saved the record and cleared the queue.
- Browser console: no application warnings or errors during the final check.

All database tests and browser mutations used an isolated local preview with production database and email configuration disabled. No OS-level app installation or physical iOS/Android device test was performed. Browser install prompts depend on the device/browser. The update is implemented locally and has not been deployed by this task.
