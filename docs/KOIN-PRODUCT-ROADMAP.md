# KOIN — Product roadmap and architecture plan

*7 December 2026. Based on [KOIN-PRODUCT-GAP-ANALYSIS.md](KOIN-PRODUCT-GAP-ANALYSIS.md) and [COMPETITIVE-INTELLIGENCE.md](COMPETITIVE-INTELLIGENCE.md).*

## Principles

1. **Make what exists trustworthy before adding modules.** A church that sees a wrong number, or a member who gets a WhatsApp message they didn't agree to, loses trust in everything else.
2. **Extend, don't rebuild.** Follow-up, attention, the job queue, automations and groups are already sound. New work builds on them.
3. **People, not features.** Each item has to help a leader know someone, reach someone or care for someone.
4. **Every change follows the house rules:**
   - permission checks on the server;
   - row-level security on every new church table;
   - a migration for every schema change;
   - tests for every flow;
   - no buttons or settings that don't work;
   - no fake data;
   - no compliance claims.

## Priorities

| Priority | Meaning |
|---|---|
| **P0** | Trust and reliability fixes. Do first; they're small. |
| **P1** | The next release. Deepens "nobody is missed", where KOIN already leads. |
| **P2** | Next. Broadens KOIN to match the stronger rivals. |
| **P3** | Later, or on demand. |

**Complexity:**

| Size | Effort |
|---|---|
| XS | Under half a day |
| S | About a day |
| M | Two to four days |
| L | One to two weeks |
| XL | More than two weeks |

---

## P0 — Trust and reliability

### P0.1 WhatsApp consent: enforce opt-in, support opt-out
- **Why:** Opt-in is collected but never checked. Meta's policy requires permission, and a reported number can be restricted for every church using it.
- **What exists:** `people.whatsappOptIn` on every form and in import; `sendMessage`; `resolveAudience`; the inbound webhook.
- **Changes:**
  - `sendMessage` refuses WhatsApp to people who haven't opted in. The message is stored as `not_sent` with a reason the user can read.
  - Broadcast audiences leave out people who haven't opted in, and the preview shows how many were skipped and why.
  - Inbound "STOP" (and close variants) sets opt-in to false, records when and how, and sends one confirmation. "START" opts back in.
  - Email gets an unsubscribe link with a signed token, plus a new `emailOptOut` flag.
  - The profile shows consent with its date and source.
  - Tap-to-send (manual WhatsApp) is the user's own phone, so it is not blocked. It does show a warning when the person hasn't opted in.
- **Depends on:** nothing.
- **Size:** S–M.
- **Acceptance criteria:**
  - Sending to a person without opt-in creates `not_sent` with the reason "No WhatsApp permission", and nothing is sent to Meta.
  - A broadcast to 10 people, 3 without opt-in, sends 7 and reports 3 skipped.
  - An inbound "STOP" sets opt-in to false and is shown on the timeline.
  - Integration and end-to-end tests cover all of the above.

### P0.2 Require the WhatsApp webhook signature
- **Why:** Without `WHATSAPP_APP_SECRET`, anyone can post fake statuses or messages.
- **Changes:**
  - Reject webhook POSTs with 401 when the secret is missing in production. Allow them only in development.
  - The environment check warns at startup.
- **Size:** XS.
- **Acceptance criteria:** a POST without a valid signature returns 401 in production mode, covered by a test.

### P0.3 Reliable background jobs
- **Why:** Scheduled messages and reminders can wait up to a day, and a crashed job never runs again.
- **What exists:** `scheduled_jobs`, `claimDueJobs`, the `kickWorker` throttle, the `/api/cron` route protected by `CRON_SECRET`.
- **Changes:**
  - **Recover stuck jobs.** A job left in `running` for more than 10 minutes goes back to `pending`, or to `failed` once it has used all its attempts.
  - **Idempotency key.** Add `dedupeKey` to `scheduled_jobs`, unique per church, so the same send can't be queued twice. Message sends check the message's status before sending.
  - **Clean up old rows:**
    - rate limits older than a day;
    - finished jobs older than 30 days;
    - expired sessions;
    - read notifications older than 180 days.
  - **Run the cron every 5 to 15 minutes.** Vercel Hobby only allows daily crons, so the options are:
    - **(a) Vercel Pro.**
    - **(b) A free external scheduler** (for example cron-job.org or a GitHub Actions schedule) calling `/api/cron` with the bearer secret.

    This is the owner's decision; the code works with either.
- **Size:** M.
- **Acceptance criteria:**
  - A job forced into `running` with an old timestamp is retried on the next cycle.
  - Queuing the same message twice produces one send.
  - The clean-up removes only old rows, shown by a test.

### P0.4 Numbers that stay correct when stages change
- **Why:** Reports and attention assume stage positions 2, 4 and 5.
- **Changes:**
  - Add a `milestone` column to `follow_up_stages`, an enum with these values: `contacted`, `returned`, `connected`, `member` and none.
  - The migration fills it in from the current default positions.
  - The stages editor lets an admin say which stage means what.
  - `reports.ts`, `attention.ts` and `followup.ts:596` read the milestone instead of the position.
- **Size:** S.
- **Acceptance criteria:** after reordering stages, the reports' return rate still counts people who reached the "returned" stage. Covered by a test.

### P0.5 One absence rule
- **Changes:**
  - Create one `absence.ts` service: "regular" means present at least K of the last M services, and "absent" means missing the last N.
  - The Attendance page and People view both use it.
  - The wording matches the rule.
- **Size:** S.
- **Acceptance criteria:** both screens show the same people for the same settings. Covered by a test.

### P0.6 Remove settings that do nothing
- **Changes:**
  - Hide the WhatsApp notification toggle until P2.3 makes it real.
  - Wire `cancelTask` to a button, or remove it.
  - Remove the unused trigger values from the interface. They stay in the enum until P1.3 uses them.
  - Removing a pathway step **archives** the step instead of deleting it. Progress is kept and the admin is warned.
- **Size:** S.

### P0.7 Faster, partial-safe broadcasts
- **Changes:**
  - Check the plan limit once for the whole audience before starting.
  - Queue one job per batch of 50 instead of sending everything inside one transaction.
  - A failure affects only its own batch.
  - The broadcast shows progress: queued, sent, failed.
- **Size:** S–M.
- **Acceptance criteria:**
  - A 500-person broadcast runs no more than one limit check.
  - If a batch fails, the batches already sent stay sent.

### P0.8 Error and empty pages
- **Changes:**
  - Add a root `not-found.tsx` and a root `global-error.tsx`.
  - Add empty states for reports, admin and account pages.
- **Size:** XS.

**P0 total: about 1.5–2 weeks.**

---

## P1 — Nobody is missed, with accountability

### P1.1 Follow-up outcomes, calling queue and escalation
- **Why:** This is the African follow-up culture (Ekklesia, Ranleti) and Pushpay's "who needs attention". KOIN already has the base.
- **What exists:** tasks with method, due date and free-text outcome; `processOverdueTasks`; `lastContactAt`.
- **Changes:**
  - **Structured outcome on each task.** Add `disposition`, an enum with these values: `reached`, `no_answer`, `voicemail`, `wrong_number`, `call_back`, `not_interested`, `visited`. The free-text note stays.
  - **Automatic next step.** "No answer" proposes a retry tomorrow; "wrong number" flags the phone for checking.
  - **Calling queue**, under "My follow-up → Call list":
    - one person at a time;
    - tap-to-call and tap-to-WhatsApp;
    - a short call script per stage, an optional `script` field on `follow_up_stages`;
    - one-tap outcomes.
  - **Escalation:**
    - A task overdue by `escalateAfterHours`, a church setting, notifies the Follow-up Leader once.
    - After two escalations, it appears on the leader's attention list.
  - **Follow-up worker report:** tasks due, done, overdue, and outcome mix per person over the period. Only users with `followup.assign` can see it.
- **Depends on:** P0.3, because escalations are jobs.
- **Size:** M–L.
- **Acceptance criteria:**
  - A volunteer works through the call list on a phone, recording outcomes without leaving the page.
  - A task left overdue past the threshold notifies the leader exactly once.
  - The worker report matches the task records.
  - Volunteers still see only their own tasks.

### P1.2 Absence review queue with approved messages
- **Why:** This is Churchly's best idea, a leader approving each message, with Discuva's careful wording. It turns the absence list into action.
- **What exists:** the absence rule (P0.5), message templates, WhatsApp sending.
- **Changes:**
  - **New table `absence_reviews`:**
    - person;
    - period;
    - status `open`, `reached_out`, `resolved` or `dismissed`;
    - assigned leader: their group leader, else their follow-up person, else the pastor role;
    - outcome note;
    - who resolved it and when.
  - **Weekly job:** a person newly absent gets one open review. It is never duplicated for the same period.
  - **Suggested message:** each review shows a draft from a church template, which the leader edits and approves. Nothing is sent automatically. This respects P0.1 consent.
  - **"Absent people" screen:** filters for mine, all, group and unassigned. Bulk-assigning is allowed for users with `people.edit`.
  - Reviews appear on the attention list and the person's timeline.
- **Depends on:** P0.1, P0.3, P0.5.
- **Size:** M–L.
- **Acceptance criteria:**
  - Missing three services creates one review, assigned to the group leader.
  - Approving a draft sends it once and records it.
  - Resolving the review removes it from attention.
  - A person who returns is resolved automatically with the outcome "returned".

### P1.3 Automation studio, version 1
- **Why:** Rivals sell "workflows"; KOIN has one hard-wired automation. Planning Center's design is the model, built on KOIN's job queue.
- **What exists:** the `automations` table (trigger, steps as JSON, cursor), the step runner inside `followup.ts`, `scheduled_jobs`.
- **Changes:**
  - **Triggers:**
    - visitor created (exists);
    - prayer request received;
    - care case opened;
    - faith decision recorded;
    - person became a member;
    - absence review opened;
    - birthday (daily);
    - discipleship step completed;
    - discipleship stalled.
  - **Optional conditions:** person status, tag, group kind, age band.
  - **Actions:**
    - assign (round robin by role);
    - create task;
    - send template, with a delay;
    - notify a role or the assignee;
    - add tag;
    - enrol in a pathway.
  - **Engine:** extract the step runner into `automation-engine.ts`. Every trigger calls `fireTrigger(ctx, trigger, subject)`, which **queues** a job instead of running inline. Each step is its own job with a `dedupeKey` of automation + subject + step.
  - **Run history:** a new `automation_runs` table with automation, subject, status and a per-step log. The studio shows the last 100 runs and lets an admin retry a failed one.
  - **Interface:** list → edit as "When… If… Then…" with step cards; enable or disable; a test mode that shows who would match.
  - **Starter automations**, all switched off by default:
    - welcome a visitor;
    - thank a prayer requester;
    - new convert → enrol in Foundations;
    - birthday greeting;
    - absence → notify leader.
  - **Plan limits** now apply to automations that are switched on.
- **Depends on:** P0.3.
- **Size:** L.
- **Acceptance criteria:**
  - Each trigger runs its automation exactly once per event.
  - Retrying a run doesn't duplicate messages.
  - Run history shows each step's result.
  - A disabled automation never runs.
  - Permissions: only `automations.manage` (new, split from `organization.manage`) can edit.

### P1.4 Weekly house-fellowship and cell reports
- **Why:** A must-have for churches with house fellowships (Ekklesia, Shaddai). KOIN already has fellowships, leaders and placement.
- **Changes:**
  - **New table `group_reports`:**
    - group and meeting date, unique together;
    - attendance, entered through the existing group attendance;
    - visitors as name and phone, each of which can create a visitor with follow-up;
    - testimonies;
    - prayer points;
    - offering amount, optional, with "pending confirmation" status for finance;
    - notes;
    - submitted by and when.
  - **Form:** one mobile screen with a draft saved in the browser until it's sent, so it survives a bad connection.
  - **Coordinator view:** a traffic light for each group — reported, late or missing — for the week, with a nudge button.
  - **Leader reminder:** a reminder the day after the meeting if no report has arrived, through notifications.
- **Depends on:** P0.3.
- **Size:** M.
- **Acceptance criteria:**
  - A leader submits on a phone in under two minutes.
  - Visitors entered there appear in follow-up with a named owner.
  - The coordinator sees missing reports.
  - Group leaders can only report for their own groups.

### P1.5 Better reports
- **Changes:**
  - A custom date range.
  - CSV export of each section.
  - New sections: attendance (services and groups), group reports, follow-up outcomes, absence reviews.
  - Breakdown by group and by follow-up worker.
  - One clearly labelled "return rate" definition shared with the dashboard.
- **Depends on:** P0.4, P1.1, P1.2, P1.4.
- **Size:** M.

### P1.6 People list power tools
- **Changes:**
  - **Filters:** group, ministry, age band, gender, joined or first-visit dates.
  - **Bulk actions:** tag, status, assign leader, add to group, archive — limited to 500 rows and audited.
  - **Restore archived people.**
  - **Duplicates:** a check when adding someone by hand, and a merge tool for two records (moves timeline, groups, gifts and attendance; audited).
- **Size:** M–L.

### P1.7 Attention items you can act on
- **Changes:** mark an attention item handled, or snooze it for 7 days. Stored in an `attention_dismissals` table with person, kind, until and by whom. Dates use the church's timezone.
- **Size:** S.

**P1 total: about 6–8 weeks.**

---

## P2 — Broader reach

| # | Item | Notes | Size |
|---|---|---|---|
| P2.1 | **Member web app (PWA)** | <ul><li>Sign-in for members with a magic link by email or a WhatsApp code.</li><li>Members see announcements, events (register), their groups, their own profile and household (edit, with changes going to an approval queue), their own prayer requests, and their giving history once P2.4 is done.</li><li>A service worker caches the shell for poor connections.</li><li>A new `member_accounts` table, separate from team users, so members can never reach team permissions.</li></ul> | XL |
| P2.2 | **SMS** | <ul><li>A provider adapter (Termii is the local standard).</li><li>Used as a fallback when WhatsApp isn't allowed or fails, only for people who opted in to SMS.</li><li>Counted per plan.</li></ul> | M |
| P2.3 | **WhatsApp notifications for the team** | Makes the hidden toggle real for assignments and escalations, using an approved utility template. | S |
| P2.4 | **Online giving into the church's own Paystack** | <ul><li>The church connects its own Paystack subaccount or keys, stored encrypted.</li><li>A public give page with funds.</li><li>A webhook records the gift.</li><li>KOIN never holds the money.</li><li>Then yearly statements.</li></ul> | L |
| P2.5 | **Volunteer rotas and service plans** | <ul><li>Teams, positions, availability and blockout dates, rota requests with accept or decline, and reminders.</li><li>An order of service for each occurrence.</li></ul> | L |
| P2.6 | **QR self check-in** | <ul><li>A link for each service occurrence: the member enters a phone number and is matched, or a visitor is created.</li><li>Feeds attendance.</li></ul> | M |
| P2.7 | **Counselling appointments** | Care appointments with time, place and counsellor; reminders; private to the care team. | M |
| P2.8 | **Custom fields, photo upload, membership number** | <ul><li>Typed custom fields per church.</li><li>Person photos using the existing upload checks.</li><li>A sequential membership ID per church.</li></ul> | M |
| P2.9 | **Public sandbox demo** | A read-only demo church, reset nightly, with role personas (pastor, follow-up volunteer, fellowship leader). | M |
| P2.10 | **Branches, first step** | <ul><li>A "network" that owns several churches.</li><li>Network admins see combined dashboards and reports only (counts, not personal data).</li><li>Each church keeps its own RLS.</li></ul> | L |
| P2.11 | **Discipleship sessions, completed** | Edit and delete sessions, session attendance using the `class` attendance kind, reminders. | S–M |

## P3 — Later

| Item | Size |
|---|---|
| Children's check-in with pickup codes, allergy alerts and an authorised-guardian list, to Planning Center's standard | XL |
| Event tickets and payments; waiting lists; QR check-in | L |
| Prepaid messaging credit | M |
| Pledges and campaigns | M |
| Department budget requests and approvals | L |
| Two-person offering counts; gifts that can't be edited, only corrected | M |
| Asset register; room and facility bookings | M |
| Cell multiplication suggestions | M |
| Moving files out of Postgres into object storage | M |
| Yoruba, Igbo, Hausa and French interface | L |
| Filters and export for the audit log | S |

---

## Billing and pilots

- **Pilots** stay complimentary on the top plan through the existing `/join/[code]` pilot links. No code change is needed.
- **Plan placement of new features**, a proposal for the owner to confirm:
  - **Free:** call outcomes, absence review and weekly fellowship reports, because they are the core promise.
  - **Starter and above:** automation studio.
  - **Growth and above:** SMS, online giving and branches.
- **Rule:** no plan limit is shown for a feature that isn't built.

---

## Architecture plan (P0 and P1)

### Database changes (migrations 0012 onwards)

| Migration | Change |
|---|---|
| 0012 consent | <ul><li>`people`: `whatsapp_opt_in_at`, `whatsapp_opt_in_source`, `email_opt_out`, `email_opt_out_at`.</li><li>Fill `whatsapp_opt_in_at` from `created_at` where opt-in is already true.</li></ul> |
| 0013 jobs | <ul><li>`scheduled_jobs`: `dedupe_key text`, `started_at timestamptz`, and a unique index `(organization_id, dedupe_key)` where the key is not null.</li></ul> |
| 0014 stage milestones | <ul><li>Enum `stage_milestone`.</li><li>`follow_up_stages.milestone`, `follow_up_stages.script`.</li><li>Fill from positions.</li></ul> |
| 0015 discipleship steps | <ul><li>`discipleship_steps.archived_at`.</li></ul> |
| 0016 follow-up outcomes | <ul><li>Enum `task_disposition`.</li><li>`follow_up_tasks.disposition`, `follow_up_tasks.escalated_at`, `follow_up_tasks.escalation_count`.</li><li>Organisation setting `escalate_after_hours`.</li></ul> |
| 0017 absence reviews | <ul><li>`absence_reviews` table.</li><li>Unique `(organization_id, person_id, period_start)`.</li><li>RLS.</li></ul> |
| 0018 automations | <ul><li>Add the new trigger enum values.</li><li>`automations.conditions jsonb`, `automations.description`.</li><li>New table `automation_runs`: automation, subject type and id, status, steps log as jsonb, started and finished. RLS.</li></ul> |
| 0019 group reports | <ul><li>`group_reports` table.</li><li>Unique `(organization_id, group_id, meeting_date)`.</li><li>RLS.</li></ul> |
| 0020 attention dismissals | <ul><li>`attention_dismissals` table. RLS.</li></ul> |

**Every new church table** has these:
- `organization_id`;
- RLS enabled and forced, with the standard policy;
- an entry in `TENANT_TABLES`, so the existing tenancy test covers it automatically;
- a place in `eraseChurch`, so church deletion still erases everything.

### Services

All live in `src/server/services/`:

| Service | Status | Responsibility |
|---|---|---|
| `consent.ts` | new | `canMessage(person, channel)`, `recordOptIn` and `recordOptOut`. Used by messaging, broadcasts, automations and the webhook. |
| `jobs.ts` | extended | Recovery, dedupe and clean-up. `enqueue(kind, payload, {runAt, dedupeKey})`. |
| `absence.ts` | new | The single rule, plus reviews. |
| `automation-engine.ts` | new | `fireTrigger`, `evaluateConditions`, step runners and run logging. The current visitor automation moves here unchanged in behaviour. |
| `group-reports.ts` | new | Group reports. |
| `followup.ts` | extended | Dispositions, call queue and escalation. |
| `reports.ts` | extended | Milestones, new sections and CSV. |
| `people.ts` | extended | Filters, bulk actions, restore, merge and the shared `findDuplicates`. |

### Permissions

These are added to `src/lib/permissions.ts` and checked on the server.

| Permission | Who gets it |
|---|---|
| `absence.view` | pastors, follow-up leader, group overseers, and group leaders for their own groups |
| `absence.manage` | pastors and follow-up leader |
| `automations.manage` | new; owner and admin. Today automations sit under `organization.manage`, and admins keep that access through the role sync |
| `groups.report` | group leaders, for their own groups only, checked through group leadership |
| `groups.reports.view` | coordinators and superintendents |
| `followup.reports.view` | follow-up leader and pastors |
| `people.bulk` | admin and pastor |
| `people.merge` | admin and pastor |

Existing roles get the new permissions through the next role-defaults sync, and the change is noted in the changelog. Custom roles are not changed.

### Interface

New screens, all using existing components (`PageHeader`, `FilterTabs`, cards, dialogs) and responsive on phones:

- Follow-up → **Call list**.
- **Absent people** (replaces the two separate lists).
- Admin → **Automations**, with list, editor and run history.
- Groups → **Weekly reports**, the leader form and coordinator view.
- Reports → new sections and export.
- People → filters panel, bulk bar and merge dialog.

### Background jobs

New job kinds:
- `absence.scan` (weekly, per church, in its own timezone);
- `followup.escalate`;
- `automation.step`;
- `group_report.remind`;
- `birthday.scan` (daily);
- `broadcast.batch`;
- `maintenance.cleanup`.

All are idempotent through `dedupeKey`.

### Integrations

- **WhatsApp:** STOP and START handling in the webhook; the signature is required.
- **Email:** unsubscribe link.
- **External** (P2): Termii for SMS; the church's own Paystack for giving.

### Migration and rollout

- **Additive first.** New columns can be null or have defaults, and backfills run inside the migration.
- **No destructive changes.** Enum values that are no longer used are left in place.
- **Order of release:**
  1. Each P0 item as its own commit and deploy.
  2. P1.1 → P1.2 → P1.3 → P1.4 → P1.5 → P1.6 → P1.7.
- **Before every push:** lint, type check, vitest, the full Playwright run and `next build`. The production deploy status is checked after each push.
- **Feature visibility:** new features go live complete. Nothing is shown before it works.

---

## Decisions for the owner

1. **Cron frequency (P0.3):** Vercel Pro, or a free external scheduler calling `/api/cron`?
2. **Plan placement** of the new P1 features: confirm the proposal in "Billing and pilots".
3. **Order within P1:** the recommended order is follow-up outcomes, then the absence queue, then automations, then fellowship reports. Fellowship reports can move first if your pilot churches rely on house fellowships.
