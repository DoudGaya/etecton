# Deploy E-Tecton to Vercel

## Environment

The project pins Node 22.x (22.18 or newer locally). Vercel deploys the installed Next.js version. The fonts are self-hosted, so builds do not fetch Google Fonts. Source font licensing is included under `app/fonts/LICENSE.txt`.

Connect a Turso **Starter** database in the Vercel marketplace and use the same primary region as the app (`dub1`, Dublin). The account owner must accept the marketplace terms. Do not connect a production database to untrusted preview branches.

Required production variables:

| Name | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | The connected remote `libsql://…` URL |
| `TURSO_AUTH_TOKEN` | Database authentication token; store as sensitive |
| `BOOTSTRAP_TOKEN` | A fresh random 32-byte token protecting first-run setup |
| `ENCRYPTION_KEY` | A separate random 32-byte secret for MFA encryption; back up securely |
| `CRON_SECRET` | A third random secret, used by Vercel Cron authentication |
| `APP_URL` | Optional canonical HTTPS origin, particularly when using a custom domain |

Optional email variables are `RESEND_API_KEY` and `NOTIFICATION_FROM`. The sender must be verified with Resend. Each member can opt into the daily digest in Settings. The cron runs at 07:00 UTC / 08:00 Africa/Lagos and creates in-app reminders even when email is not configured. Messages contain record references and review requests, not salary values. Failed delivery is retained in the outbox for up to five attempts.

Never set `DATABASE_PATH` on Vercel. File uploads up to 3 MB are stored with authorized records in Turso, avoiding ephemeral filesystem storage. For larger file volumes, move attachments to private object storage with signed access and preserve the same authorization checks.

## Build and publish

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
vercel link --project etecton
vercel --prod
```

`vercel.json` specifies the Next.js framework, build/install commands, region and notification cron. Schema initialization is idempotent at first database access. Use independent remote databases for development, previews and production.

## First run

1. Visit the HTTPS deployment and create the first company administrator using the bootstrap token. Choose your actual company and project names; leave sample data unchecked for live use.
2. Enroll an authenticator in Settings. Save the one-use recovery codes shown at enrollment securely; a recovery code can replace an authenticator code at sign-in. Keep `ENCRYPTION_KEY` stable across deployments.
3. Add another administrator/director, finance officer or site reviewer. The generated temporary password must be shared privately. It must be changed before that account can perform mutations.
4. Configure the project budget, dates, approval limits, sites, BOQ, opening stock and staff rates.
5. Enable required MFA for approvals. Keep self-approval disabled unless the company explicitly chooses the logged small-team exception.
6. Test one daily report, expense, stock receipt/issue, attendance record and payroll run with two accounts. Confirm totals and exports before the pilot team uses the system.

Local preview accounts and SQLite files are never copied to the production database. If preview credentials were created during development, use them only on the local development server.

## Backups and recovery

Turso backup/PITR availability and retention depend on the chosen database plan. Enable a backup policy appropriate to the company, verify it with a restore into a separate database, and retain encrypted exports outside the app. The JSON workspace export is a portability report, not a complete disaster-recovery backup: it excludes credentials, sessions and binary attachments.

For local development, stop the application before copying `data/etecton.sqlite`; a live database may use journal files. For production, use database-native backup/export tools rather than copying application files. Back up `ENCRYPTION_KEY` separately from the database.

For a lost authenticator or administrator lockout, use authenticated database-operator access to reset the intended user's MFA secret and sessions, then issue a fresh temporary password. Verify identity through the company's recovery process and record the intervention. There is no public recovery bypass endpoint.

## Launch verification

Confirm unauthenticated API requests fail, site-limited users cannot access other sites or exports, salary records are restricted, inactive QR IDs show inactive status, reissued QR tokens stop resolving, uploaded documents require a session, self-approval is rejected, and payment actions require a reference. Monitor Vercel function errors and database usage during the pilot.

Choose a documented retention period and service objective with the company. The application does not enforce automatic record purging, and approved operational/financial records cannot be hard deleted through its UI/API. Do not erase the live database to clear sample data; use a separate pilot database and start production cleanly.

## Current deployment

The production project is live at https://etecton.vercel.app with a production-only Turso Starter database in Dublin. The E-Tecton Test Company workspace has been initialized with illustrative records and administrator/director test accounts. Existing accounts and records survive deployments. The bootstrap token is no longer needed for sign-in. Test credentials are held only in the ignored local `tmp/LIVE-TEST-ACCOUNTS.json` file. Deployment secrets are retained in `.env.deployment.local` for secure operator backup; neither file is committed or uploaded.
