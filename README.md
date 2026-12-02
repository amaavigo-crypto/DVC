# Document Version Control (DVC)

Multi-tenant document governance: companies sign up, a platform admin approves them, then they draft, review,
publish and track acknowledgement of policies and documents with full version history and an audit trail.

This is the Document Version Control module of the Amaavigo HR portal, split out as its own product with the same
UI and features. Stack: Vite + React + TypeScript + Tailwind, Express (or Vercel functions), **MongoDB** for data and
Firebase Authentication for logins.

## What is in it

- **Portals**: Creator (drafts and publishes), Reviewer/Approver (review queue), Employee (read and acknowledge).
- **Documents**: versions with change notes and comparison, review and send-back, publish, re-review dates,
  acknowledgements and compliance tracking, policy suggestions, audit log, in-app and email notifications.
- **Platform**: company sign-up and approval, users, departments, roles and permissions (`doc.*`, `compliance.view`,
  `audit.view`, user/department/role management), plans and billing with GST invoices, group accounts (several
  organisations under one account), platform administration, and a short public landing site
  (Home, Features, Security, How it works, Pricing) whose wording and SEO text a platform admin can edit.
- Removed from the HR portal: hiring, leave, payroll, performance, tasks, people lifecycle, HRBP, wellbeing and the Ask HR assistant.

## Setup

1. Create a **new** Firebase project with Authentication (Email/Password). Put its web config in
   `firebase-applet-config.json` (it ships with placeholders).
2. Create a service account key (Project settings > Service accounts) and set `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Create a **new** MongoDB database (Atlas) and set `MONGODB_URI` (optionally `MONGODB_DB`, default `dvc`).
4. Copy `.env.example` to `.env` and fill it in (SMTP for email, `CRON_SECRET` for the daily jobs).
5. Make yourself platform admin (can approve companies):
   `npx tsx scripts/make-platform-admin.ts you@example.com --create 'a-strong-password'`
6. `npm install && npm run dev`.

## How it works

- **Auth**: the server creates logins and writes `cid / cs / perms / adm` claims onto the ID token. Every API route trusts
  only those claims, so one company can never read another's data.
- **Data**: every API module calls `adminDb()`, a Firestore-shaped adapter over MongoDB (`api/_lib/mongoFirestore.ts`). The
  browser never talks to the database: it uses `POST /api/tenant/data-*` (`api/_lib/dataApi.ts`, `src/services/dataStore.ts`).
  Open screens re-check every 20 seconds.
- **Files**: uploads are stored on the server disk (`data/uploads`) and served through HMAC-signed links.
- **Scheduled jobs**: call the daily document re-review and billing jobs from a cron service with `CRON_SECRET`.
- **Schema**: one schema per collection in `api/_lib/schemas/`, documented in [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md)
  (generated: `npm run schema:doc`). `SCHEMA_VALIDATION=warn|enforce|off`.

## Develop and test

- `npm run lint` (typecheck), `bash scripts/run-tests.sh` (all tests), `npm run build`.
- Deploy: GitHub Actions (`.github/workflows/deploy.yml`) tests, then deploys over SSH with PM2 (`ecosystem.config.cjs`),
  or deploy to Vercel (`vercel.json`).
