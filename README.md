# KOIN — Church Connection, made intentional

**KOIN** is a multi-tenant SaaS platform that helps churches care for people at scale. It brings visitor follow-up, pastoral care, discipleship, prayer and church communication into one place, built around a single idea:

> **Don't just count people. Know people.**

---

## Contents

- [What's in the box](#whats-in-the-box)
- [Architecture](#architecture)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Commands](#commands)
- [Multi-tenancy](#multi-tenancy)
- [Authentication](#authentication)
- [Roles & permissions](#roles--permissions)
- [Integrations](#integrations)
- [Background jobs](#background-jobs)
- [Testing](#testing)
- [Deployment (Vercel + Neon)](#deployment-vercel--neon)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)

---

## What's in the box

| Area | What works end to end |
| --- | --- |
| **Marketing site** | Home, Pricing, Security, About KOIN. Static and animated, with real photography (Pexels, see `public/marketing/photos/CREDITS.md`) and real product screenshots in light and dark versions. |
| **Auth** | Sign up, sign in, sign out, email verification, password reset, password change, sliding DB sessions, rate limiting. |
| **Onboarding** | Steps 1–10: account → church → info → logo → size/type → invite team → ministries → follow-up → discipleship → dashboard. |
| **Overview** | "What needs my attention?": this week's numbers, an attention engine, your follow-ups, a permission-filtered activity feed. |
| **People** | Directory with search, filters and pagination, profiles with timeline, tags, attendance, CSV import (preview, validation, duplicate detection), audited CSV export. |
| **Follow-Up** | Visitor journey board (configurable stages), tasks (complete, reschedule, reassign), round-robin automation, welcome message, overdue alerts. |
| **Care** | Cases with priority, status, assignment, escalation, resolve/reopen, and private pastoral notes that are excluded server-side. |
| **Discipleship** | Pathways and steps, enrolment, mentors, a progress grid, classes, and "may need encouragement". |
| **Prayer** | Requests with private / team / community / anonymous visibility, assignment, "I prayed", answered prayers with testimonies. |
| **Groups** | Groups, leaders, members, attendance taking; leaders see only their groups. |
| **Messages** | WhatsApp / email / SMS history, templates, scheduling, retry. Honest "Not sent" when a channel isn't connected. |
| **Reports** | Follow-up, people, discipleship, care and prayer trends. Permission-aware. No "spiritual health" score. |
| **Administration** | Team & invitations, roles & granular permissions, church settings, QR codes & public links, integrations, billing & plan limits, audit log. |
| **Public forms** | `/c/<church>/connect` and `/c/<church>/prayer`, protected by a honeypot, a fill-time check and rate limits. |
| **Appearance** | Light, Dark or System across the **whole site** (app, marketing, sign-in, public forms). Saved to the account for signed-in users and in a cookie for visitors; applied before first paint. |

Demo data: **Grace City Church** (1,842 people, 73 visitors, 34 prayer requests, 12 care cases, 8 pathways, 42 groups) and **Hope Chapel** (a second church for isolation demos). All of it is fictional.

---

## Architecture

```
Next.js 16 (App Router, React 19, TypeScript)
├── Server Components ── render pages; every page calls requireOrgPage()
├── Server Actions ───── mutations; every action calls requireOrg(slug, permission)
├── Route Handlers ───── /api/v1/* REST, /api/cron, /api/files, /api/webhooks/whatsapp
└── src/server/services/* ── the domain layer: all business rules + authorization
        │
        ▼
Drizzle ORM → PostgreSQL (Neon in production)
        └── Row-Level Security on every tenant table (defence in depth)
```

**Design choices**

- **Drizzle over Prisma**: no binary engine, serverless-friendly, and SQL-level control (needed for RLS and the attention engine).
- **The services layer is the security boundary.** Pages, actions and API routes are thin. Each service checks permissions and scopes every query to the organization. The integration tests exercise the same services the UI uses.
- **`cacheComponents` is intentionally off.** Workspace pages are per-request, tenant-scoped and sensitive, so nothing from them can enter a shared cache. Marketing pages are still statically prerendered.
- **Tailwind v4 design tokens** (`src/app/globals.css`). Colours are CSS variables, so dark mode redefines the palette under `html.dark` and every component adapts without `dark:` classes.

---

## Local setup

Prerequisites: **Node 20.9+** (developed on Node 24), **Docker**.

```bash
npm install
docker compose up -d          # Postgres 16 with a NON-superuser app role (so RLS applies)
cp .env.example .env          # then fill ENCRYPTION_KEY and CRON_SECRET (commands in the file)
npm run db:migrate            # schema + RLS policies + permission catalog + plans
npm run db:seed               # demo churches (use `-- --reset` to recreate)
npm run dev                   # http://localhost:3000
```

Sign in at `/login` with any demo account. The password for all of them is **`koin-demo-2026`**.

| Email | Role |
| --- | --- |
| admin@gracecity.demo | Owner |
| david@gracecity.demo | Pastor |
| john@gracecity.demo | Follow-Up Leader |
| esther@gracecity.demo | Care Team |
| ruth@gracecity.demo | Prayer Team |
| samuel@gracecity.demo | Discipleship Leader |
| grace@gracecity.demo | Group Leader |
| admin@hopechapel.demo | Owner of a second church (isolation demo) |

Sign in as different roles to see the same church through different permissions.

> Without `RESEND_API_KEY`, emails (verification, reset, invitations) are **not sent**. In development the links are printed to the server log, and invitation links are shown in the UI to copy.

---

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Postgres connection for the app role. Use a non-superuser (Neon's default owner role is fine), otherwise RLS is bypassed. On Neon use the **pooled** URL; prepared statements are disabled automatically for poolers. |
| `APP_DATABASE_URL` | Recommended | The restricted account the app runs as, created with `CREATE ROLE koin_app LOGIN PASSWORD '…'` (no BYPASSRLS). Each deploy grants it table access and checks it can connect (the deploy stops if not). Neon's owner role can skip row-level security, so without this the database's own wall between churches is off; the KOIN team page shows whether it's on. |
| `NEXT_PUBLIC_APP_URL` | ✅ | Public base URL for email links, invites, QR codes and CSRF origin checks. |
| `ENCRYPTION_KEY` | ✅ for integrations | 32 random bytes, base64. Encrypts WhatsApp credentials (AES-256-GCM). |
| `CRON_SECRET` | ✅ in production | Bearer secret for `/api/cron` (Vercel Cron sends it automatically). |
| `DATABASE_POOL_MAX` | – | Connections per instance (default 10; use 1–5 on serverless). |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | – | Send email from a Gmail address via SMTP. Needs 2-Step Verification and an [App Password](https://myaccount.google.com/apppasswords). About 500 emails/day. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | – | Any other SMTP server. |
| `RESEND_API_KEY`, `EMAIL_FROM` | – | Transactional email through Resend (needs a verified domain you own). `EMAIL_FROM` overrides the sender for any provider. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | – | Enables the WhatsApp webhook (replies and delivery ticks). Callback URL: `/api/webhooks/whatsapp`. |
| `WHATSAPP_APP_SECRET` | – | Meta app secret; when set, webhook signatures (`X-Hub-Signature-256`) are required. |
| `PAYSTACK_SECRET_KEY` | – | Turns on online payments (card, transfer, USSD). Paystack webhook URL: `/api/webhooks/paystack`. |
| `PLATFORM_ADMIN_EMAILS` | – | KOIN team members who can create pilot links at `/platform`. |
| `NEXT_PUBLIC_COMPANY_*`, `NEXT_PUBLIC_SUPPORT_*` | – | Business name, CAC number, address, support email and phone for the Contact and legal pages (needed for Paystack approval). |

Each church enters its own WhatsApp credentials in **Administration → Integrations**. They are stored encrypted in the database, never in environment variables.

---

## Commands

```bash
npm run dev            # dev server
npm run build          # production build
npm start              # serve the production build
npm run lint           # ESLint (incl. React purity rules)
npm run typecheck      # tsc --noEmit
npm test               # Vitest integration tests (real Postgres, koin_test DB)
npm run test:e2e       # Playwright E2E against a production build on :3100
npm run db:generate    # generate a migration after editing src/server/db/schema.ts
npm run db:migrate     # apply migrations + sync reference data
npm run db:seed        # seed demo data
node scripts/capture-screens.mjs [baseUrl]   # refresh marketing screenshots from the real app
THEME=dark node scripts/capture-screens.mjs  # …and their dark-mode versions (*-dark.png)
```

---

## Multi-tenancy

Every church is an `organizations` row, and every tenant-owned table carries `organization_id`. Isolation is enforced in **three independent layers**:

1. **Membership-derived context.** The URL slug (`/w/<slug>`) is only a selector. `loadOrgContext()` grants access solely from an **active** `organization_memberships` row for (organization, signed-in user). A non-member gets a 404 that looks identical to "no such church", so slugs can't be probed. Client-supplied organization IDs are never trusted.
2. **Scoped services.** Every service query filters by `ctx.orgId`. Record lookups use `id AND organization_id`, so changing an ID in a URL or request returns "not found" (IDOR-safe). Assignees are validated as members of the same church.
3. **Postgres Row-Level Security.** All 33 tenant tables have `ENABLE` + `FORCE ROW LEVEL SECURITY`, with a policy comparing `organization_id` to the transaction-local `koin.org_id`. `runInTenant()` sets it per transaction. With no tenant set, **no rows are visible** (fail closed). Narrow system paths (org creation, invitation acceptance, public files, cron) use `runAsSystem()` and apply their own filters.

See `drizzle/0001_rls.sql` and `src/server/db/index.ts`.

---

## Authentication

- Passwords: **scrypt** (N=2¹⁵, r=8) with constant-time comparison. Unknown emails are hashed against a dummy hash, so timing doesn't reveal which accounts exist.
- Sessions: random 256-bit tokens in an `httpOnly`, `SameSite=Lax` (and `Secure` in production) cookie. Only the **SHA-256 hash** is stored in the database. Sessions last 30 days with sliding renewal. Changing or resetting a password signs the user out of other devices.
- Email verification and password reset use single-use hashed tokens (48h and 1h), consumed atomically. Forgot-password gives the same response whether or not the account exists.
- Rate limits (Postgres-backed, so they work across serverless instances) cover sign-in per IP and per email, sign-up, password reset, church creation, search and public forms.
- `src/proxy.ts` only bounces visitors without a session cookie. The real checks happen server-side in every page, action and route handler.

---

## Roles & permissions

The permission catalog lives in `src/lib/permissions.ts` (37 permissions across People, Follow-Up, Care, Prayer, Discipleship, Groups, Messages, Reports and Administration).

- **Built-in roles** are created for every church: Owner, Pastor, Follow-Up Leader, Care Team, Prayer Team, Discipleship Leader, Group Leader. Their permissions can be edited (except Owner, who always has everything).
- **Custom roles** can be created by admins with `roles.manage`.
- **Per-member overrides** grant or revoke individual permissions on top of a role (`permissions.manage`).
- Effective permissions = role ∪ granted − revoked (owners: all).

**Scoped visibility**, enforced in SQL and shared by lists, search, reports and the attention engine:

- `care.view` → only cases assigned or escalated to you. `care.view_all` → every case.
- `care.private_notes` → private pastoral notes. Without it they are excluded from queries, so they never appear in responses, search, exports or reports, and timelines omit care entirely for those without care access.
- Prayer: `private` (prayer managers and assignees), `team` (`prayer.view`), `community` (any team member), `anonymous` (team-visible, identity stripped in SQL unless `prayer.manage`).
- `groups.view` → only groups you lead or assist. `groups.manage` → all groups.

**Escalation guards**:

- Non-owners can't grant permissions they don't hold.
- Only owners can create or demote owners.
- Nobody can change their own access.
- A church always keeps at least one owner.
- Role, permission, export, private-note access, sign-in and settings changes are written to the audit log.

---

## Integrations

Integrations sit behind a provider interface (`src/server/integrations`). KOIN never fakes delivery: if a channel isn't connected, the message is stored with status **Not sent** and the reason.

| Channel | Status |
| --- | --- |
| **WhatsApp** (Meta Cloud API) | Implemented. Credentials are verified against Meta when connecting, encrypted at rest and decrypted only server-side. Delivery-status webhook at `/api/webhooks/whatsapp`. Meta only allows free-form text inside the 24-hour customer-service window; outside it Meta rejects the message and KOIN records it as `failed`. |
| **Email** (Gmail/SMTP or Resend) | Implemented. Gmail via `GMAIL_USER` + `GMAIL_APP_PASSWORD`, any SMTP server via `SMTP_*`, or Resend via `RESEND_API_KEY`. `/api/health` shows which one is active (send `Authorization: Bearer <CRON_SECRET>` to see the details). |
| **SMS** | Interface only; messages are recorded as Not sent. |
| **Payments** | Paystack (cards, transfer, USSD), monthly or yearly in naira. See `docs/pricing.md`. |

---

## Background jobs

`scheduled_jobs` is a small Postgres queue claimed with `FOR UPDATE SKIP LOCKED`. It handles:

- message delivery
- scheduled messages
- delayed automation steps
- notification emails

Jobs run:

- immediately after user actions, via Next's `after()`
- once a day (06:00 UTC) via **Vercel Cron** → `GET /api/cron`, authenticated with `CRON_SECRET`. This run also sends overdue follow-up notifications, once per task.

Vercel's Hobby plan only allows daily cron jobs. On Pro, change the schedule in `vercel.json` to `*/15 * * * *`. Alternatively, keep Hobby and have any external scheduler (for example cron-job.org or a scheduled GitHub Action) call `GET /api/cron` with the header `Authorization: Bearer <CRON_SECRET>`. With a daily cron, scheduled messages and delayed automation steps still go out as soon as anyone uses the app, but otherwise wait for the next daily run.

---

## Testing

```bash
docker compose up -d && npm test          # 39 integration tests
npm run build && npm run test:e2e         # 18 Playwright tests (desktop + Pixel 7)
```

- **Integration (Vitest, real Postgres)** covers:
  - **Tenancy:** Church A vs Church B IDOR across every module, search and export leakage, RLS read/write blocking, fail-closed with no tenant set, and a check that every tenant table has RLS forced.
  - **Permissions:** every built-in role, custom roles, overrides and privilege escalation.
  - **Workflows:** connect card → automation → task → completion; overdue handling; care private notes; prayer visibility and anonymity; the discipleship lifecycle; messaging; CSV import and export.
  - **Regressions:** correlated-query counts.
- **End-to-end (Playwright, production build)** covers:
  - **Auth:** signup → church → dashboard; logout/login; verification; reset-token reuse; account enumeration.
  - **Isolation:** cross-church UI and API isolation.
  - **Server-side permissions:** checked per role.
  - **Security:** private notes over API; CSRF.
  - **Workflows:** QR connect card → follow-up completion; care; prayer; search.
  - **Theme:** dark mode persists across devices and applies site-wide, including for signed-out visitors.
  - **Mobile layouts:** no element passes the screen edge.

---

## Deployment (Vercel + Neon)

1. Create a Neon project. Use the **pooled** connection string for `DATABASE_URL`, and the direct (unpooled) string when running migrations.
2. Migrations run automatically on every Vercel deploy (the `vercel-build` script runs `scripts/migrate.ts` before `next build`, using `DATABASE_URL_UNPOOLED` when present). It enables `pg_trgm` and `citext`, applies the schema and RLS, and syncs the permission catalog and plans; already-applied migrations are skipped. To run it by hand: `DATABASE_URL=<direct url> npm run db:migrate`.
3. Import the repo into Vercel and set `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `ENCRYPTION_KEY`, `CRON_SECRET` (and optionally `RESEND_API_KEY`, `EMAIL_FROM`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`). Set `DATABASE_POOL_MAX=3`.
4. Deploy. `vercel.json` registers a daily cron job (Hobby-compatible; see [Background jobs](#background-jobs) for more frequent options).
5. Optional: `npm run db:seed` against a staging database for demos. Don't seed production.

Production hardening already in place:

- CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy and Permissions-Policy headers
- `poweredByHeader` off
- generic error messages (no stack traces, SQL or IDs reach users)

---

## Project layout

```
src/
  app/
    (marketing)/           public site (static)
    (auth)/                login, signup, verify, reset
    onboarding/            step 2: create church
    w/[org]/setup/         steps 3–10
    w/[org]/(shell)/       the church workspace (overview, people, follow-up, care, …, admin)
    c/[slug]/              public connect & prayer forms
    api/                   v1 REST, cron, files, webhooks
  components/              ui (design system), shell, module components, marketing
  lib/                     permissions catalog, plans, constants, theme, utils
  server/
    auth/                  crypto, sessions, tokens
    authz/                 org context (membership → permissions)
    db/                    schema, client, RLS-scoped transactions
    services/              domain logic per module
    integrations/          WhatsApp / email providers
drizzle/                   SQL migrations (incl. 0001_rls.sql)
scripts/                   migrate, seed, reference data, screen capture
tests/                     integration (Vitest) and e2e (Playwright)
```

---

## Known limitations

- **Payments** use Paystack and are charged in naira only. Prices and how they were worked out are in [docs/pricing.md](docs/pricing.md).
  - Cards are saved for automatic renewal. Transfer and USSD payers get reminder emails instead.
  - Renewals run in the daily cron.
  - Pilot links (one free year) are created at `/platform`.
  - KOIN doesn't issue VAT invoices yet.
- **WhatsApp** needs each church's Meta Business credentials. Business-initiated messages outside the 24-hour window need Meta-approved templates, which KOIN doesn't manage yet.
- **SMS** has no provider yet.
- **Email** needs `RESEND_API_KEY`. Without it nothing is emailed: invitation links are shown in the UI, and in development verification and reset links appear in the server log.
- **File storage** (church logos) is in Postgres, limited to 512 KB PNG/JPEG/WebP. Move to object storage before allowing larger uploads.
- **CSP** allows `'unsafe-inline'` scripts, which Next.js's inline bootstrap and the pre-paint theme script need. A nonce-based CSP would tighten this.
- **Marketing photography** is from Pexels (free for commercial use) and illustrative. The people pictured are not KOIN customers. Replace them with consented photos from real churches before launch.
- **Automations** can only be edited for the "new visitor" trigger.
- **Not-found status code:** a record that doesn't exist (or belongs to another church) shows the not-found page, but under the streaming loading UI the HTTP status is 200 rather than 404. No data is exposed. Non-members of a church do get a real 404.

---

**KOIN** — Church Connection, made intentional. *Designed and built by Grove Connect.*
